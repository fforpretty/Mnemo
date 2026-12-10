export type LeaveChoice = "save" | "discard" | "stay";

export type EditorLeaveActions = {
  isDirty: () => boolean;
  /** Persist current draft. Returns false on failure. */
  save: () => Promise<boolean>;
  /** Drop unsaved draft in memory only; does not write SQLite. */
  discard: () => void;
};

type LeavePromptState = {
  resolve: (choice: LeaveChoice) => void;
};

type DirtyChecker = () => boolean;

let dirtyChecker: DirtyChecker | null = null;
let leaveActions: EditorLeaveActions | null = null;
let leaveBusy = false;
let promptState: LeavePromptState | null = null;
const promptListeners = new Set<(open: boolean) => void>();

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
  listener: (open: boolean) => void,
): () => void {
  promptListeners.add(listener);
  listener(promptState !== null);
  return () => {
    promptListeners.delete(listener);
  };
}

export function isLeavePromptOpen(): boolean {
  return promptState !== null;
}

export function isLeaveBusy(): boolean {
  return leaveBusy;
}

function notifyPromptListeners(): void {
  const open = promptState !== null;
  for (const listener of promptListeners) {
    listener(open);
  }
}

function askLeaveChoice(): Promise<LeaveChoice> {
  if (promptState) {
    // Another leave prompt already open — treat as stay.
    return Promise.resolve("stay");
  }
  return new Promise((resolve) => {
    promptState = { resolve };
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

/**
 * Unified leave guard for unloading ProjectWorkspace / leaving Writing.
 * Returns true when navigation may proceed.
 */
export async function requestLeaveWorkspace(): Promise<boolean> {
  if (leaveBusy) {
    return false;
  }
  if (!isEditorDirty()) {
    return true;
  }
  if (!leaveActions) {
    // Dirty flag without actions — block leave to avoid silent data loss.
    return false;
  }

  const choice = await askLeaveChoice();
  if (choice === "stay") {
    return false;
  }

  if (choice === "discard") {
    leaveActions.discard();
    return true;
  }

  // save and leave
  leaveBusy = true;
  try {
    const saved = await leaveActions.save();
    if (!saved) {
      return false;
    }
    return true;
  } finally {
    leaveBusy = false;
  }
}
