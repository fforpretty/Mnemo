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

type LeavePromptState = {
  kind: LeavePromptKind;
  resolve: (choice: LeaveChoice) => void;
};

type DirtyChecker = () => boolean;

let dirtyChecker: DirtyChecker | null = null;
let leaveActions: EditorLeaveActions | null = null;
let leaveBusy = false;
let editorFrozen = false;
let promptState: LeavePromptState | null = null;
const promptListeners = new Set<(view: LeavePromptView) => void>();
const freezeListeners = new Set<(frozen: boolean) => void>();
const busyListeners = new Set<(busy: boolean) => void>();

export function setEditorDirtyChecker(checker: DirtyChecker | null): void {
  dirtyChecker = checker;
}

export function isEditorDirty(): boolean {
  if (leaveActions) {
    return leaveActions.isDirty();
  }
  return dirtyChecker?.() ?? false;
}

export function registerEditorLeaveActions(
  actions: EditorLeaveActions | null,
): void {
  leaveActions = actions;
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

async function runGuardedLeave(
  kind: LeavePromptKind,
): Promise<"allow" | "block"> {
  if (leaveBusy || promptState) {
    return "block";
  }

  if (!isEditorDirty()) {
    return "allow";
  }

  if (!leaveActions) {
    // Dirty flag without actions — block to avoid silent data loss.
    return "block";
  }

  const actions = leaveActions;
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
        actions.discard();
        return "allow";
      }

      setLeaveBusy(true);
      try {
        const saved = await actions.flushSave();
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
 * Unified leave guard for unloading ProjectWorkspace / leaving Writing.
 * Returns true when navigation may proceed.
 */
export async function requestLeaveWorkspace(): Promise<boolean> {
  const result = await runGuardedLeave("leave");
  if (result === "block") {
    setEditorFrozen(false);
    return false;
  }
  // Navigation continues; workspace may unmount the editor.
  setEditorFrozen(false);
  return true;
}

/**
 * App close guard. Returns true when the window may be destroyed.
 * Caller must preventDefault before awaiting when the session may be dirty.
 */
export async function requestAppClose(): Promise<boolean> {
  const result = await runGuardedLeave("quit");
  if (result === "block") {
    setEditorFrozen(false);
    return false;
  }
  // Keep frozen until the window is destroyed to avoid late edits.
  return true;
}

/** Test-only reset for Vitest isolation. */
export function resetEditorSessionForTests(): void {
  dirtyChecker = null;
  leaveActions = null;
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
