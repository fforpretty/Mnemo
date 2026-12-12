export type LeaveChoice = "save" | "discard" | "stay";

export type LeavePromptKind = "leave" | "quit";

export type LeavePromptView = {
  open: boolean;
  kind: LeavePromptKind;
};

export type EditorLeaveActions = {
  isDirty: () => boolean;
  /**
   * Persist current draft to completion (flush in-flight + pending).
   * Returns false on failure; draft must be kept.
   */
  flushSave: () => Promise<boolean>;
  /** Drop unsaved draft in memory only; does not write SQLite. */
  discard: () => void;
};

/** Independent editors that can block navigation / app close. */
export type LeaveSourceId = "chapter" | "knowledge";

type LeavePromptState = {
  kind: LeavePromptKind;
  resolve: (choice: LeaveChoice) => void;
};

type DirtyChecker = () => boolean;

const leaveSources = new Map<LeaveSourceId, EditorLeaveActions>();

let dirtyChecker: DirtyChecker | null = null;
let leaveBusy = false;
let editorFrozen = false;
let promptState: LeavePromptState | null = null;
const promptListeners = new Set<(view: LeavePromptView) => void>();
const freezeListeners = new Set<(frozen: boolean) => void>();
const busyListeners = new Set<(busy: boolean) => void>();

export function setEditorDirtyChecker(checker: DirtyChecker | null): void {
  dirtyChecker = checker;
}

/**
 * Register or clear a leave source. Sources are independent; registering
 * knowledge must not replace chapter actions (and vice versa).
 */
export function registerLeaveSource(
  id: LeaveSourceId,
  actions: EditorLeaveActions | null,
): void {
  if (actions) {
    leaveSources.set(id, actions);
  } else {
    leaveSources.delete(id);
  }
}

/**
 * @deprecated Prefer registerLeaveSource("chapter", …). Kept as a thin alias
 * so older call sites remain valid during migration.
 */
export function registerEditorLeaveActions(
  actions: EditorLeaveActions | null,
): void {
  registerLeaveSource("chapter", actions);
}

export function isEditorDirty(): boolean {
  for (const actions of leaveSources.values()) {
    if (actions.isDirty()) {
      return true;
    }
  }
  return dirtyChecker?.() ?? false;
}

export function subscribeLeavePrompt(
  listener: (view: LeavePromptView) => void,
): () => void {
  promptListeners.add(listener);
  listener(currentPromptView());
  return () => {
    promptListeners.delete(listener);
  };
}

export function isLeavePromptOpen(): boolean {
  return promptState !== null;
}

export function getLeavePromptKind(): LeavePromptKind | null {
  return promptState?.kind ?? null;
}

export function isLeaveBusy(): boolean {
  return leaveBusy;
}

export function subscribeLeaveBusy(listener: (busy: boolean) => void): () => void {
  busyListeners.add(listener);
  listener(leaveBusy);
  return () => {
    busyListeners.delete(listener);
  };
}

export function isEditorFrozen(): boolean {
  return editorFrozen;
}

export function subscribeEditorFrozen(
  listener: (frozen: boolean) => void,
): () => void {
  freezeListeners.add(listener);
  listener(editorFrozen);
  return () => {
    freezeListeners.delete(listener);
  };
}

function currentPromptView(): LeavePromptView {
  return {
    open: promptState !== null,
    kind: promptState?.kind ?? "leave",
  };
}

function notifyPromptListeners(): void {
  const view = currentPromptView();
  for (const listener of promptListeners) {
    listener(view);
  }
}

function setLeaveBusy(next: boolean): void {
  if (leaveBusy === next) {
    return;
  }
  leaveBusy = next;
  for (const listener of busyListeners) {
    listener(leaveBusy);
  }
}

function setEditorFrozen(next: boolean): void {
  if (editorFrozen === next) {
    return;
  }
  editorFrozen = next;
  for (const listener of freezeListeners) {
    listener(editorFrozen);
  }
}

function askLeaveChoice(kind: LeavePromptKind): Promise<LeaveChoice> {
  if (promptState) {
    // Another leave prompt already open — treat as stay.
    return Promise.resolve("stay");
  }
  return new Promise((resolve) => {
    promptState = { kind, resolve };
    notifyPromptListeners();
  });
}

export function resolveLeavePrompt(choice: LeaveChoice): void {
  if (!promptState) {
    return;
  }
  const { resolve } = promptState;
  promptState = null;
  notifyPromptListeners();
  resolve(choice);
}

async function flushSources(sources: EditorLeaveActions[]): Promise<boolean> {
  for (const actions of sources) {
    if (!actions.isDirty()) {
      continue;
    }
    const saved = await actions.flushSave();
    if (!saved) {
      return false;
    }
  }
  return true;
}

function discardSources(sources: EditorLeaveActions[]): void {
  for (const actions of sources) {
    if (actions.isDirty()) {
      actions.discard();
    }
  }
}

async function runGuardedLeave(
  kind: LeavePromptKind,
  sources: EditorLeaveActions[],
): Promise<"allow" | "block"> {
  if (leaveBusy || promptState) {
    return "block";
  }

  const pending = sources.filter((actions) => actions.isDirty());
  if (pending.length === 0) {
    return "allow";
  }

  setEditorFrozen(true);

  try {
    // Re-prompt after a failed save so the user can Retry / Discard / Stay.
    while (true) {
      if (promptState) {
        return "block";
      }

      const choice = await askLeaveChoice(kind);
      if (choice === "stay") {
        return "block";
      }

      if (choice === "discard") {
        discardSources(pending);
        return "allow";
      }

      setLeaveBusy(true);
      try {
        // Re-read dirty set in case an earlier source became clean.
        const stillDirty = sources.filter((actions) => actions.isDirty());
        const saved = await flushSources(stillDirty);
        if (saved) {
          return "allow";
        }
      } finally {
        setLeaveBusy(false);
      }
      // Save failed — loop and show the dialog again.
    }
  } finally {
    // Keep frozen only while the window is about to close; caller unfreezes on block.
  }
}

/**
 * Unified leave guard for unloading ProjectWorkspace / leaving Writing or Knowledge.
 * Flushes every registered dirty leave source.
 */
export async function requestLeaveWorkspace(): Promise<boolean> {
  const result = await runGuardedLeave("leave", [...leaveSources.values()]);
  if (result === "block") {
    setEditorFrozen(false);
    return false;
  }
  setEditorFrozen(false);
  return true;
}

/**
 * App close guard. Returns true when the window may be destroyed.
 */
export async function requestAppClose(): Promise<boolean> {
  const result = await runGuardedLeave("quit", [...leaveSources.values()]);
  if (result === "block") {
    setEditorFrozen(false);
    return false;
  }
  return true;
}

/**
 * In-page leave for a single editor (e.g. switching knowledge entries).
 * Does not flush other registered sources.
 */
export async function requestScopedLeave(
  actions: EditorLeaveActions,
  kind: LeavePromptKind = "leave",
): Promise<boolean> {
  const result = await runGuardedLeave(kind, [actions]);
  if (result === "block") {
    setEditorFrozen(false);
    return false;
  }
  setEditorFrozen(false);
  return true;
}

/** Test-only freeze toggle for Vitest isolation. */
export function setEditorFrozenForTests(next: boolean): void {
  setEditorFrozen(next);
}

/** Test-only reset for Vitest isolation. */
export function resetEditorSessionForTests(): void {
  dirtyChecker = null;
  leaveSources.clear();
  leaveBusy = false;
  editorFrozen = false;
  if (promptState) {
    const { resolve } = promptState;
    promptState = null;
    resolve("stay");
  }
  promptListeners.clear();
  freezeListeners.clear();
  busyListeners.clear();
}
