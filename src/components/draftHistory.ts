export type DraftHistoryOptions = {
  /** Max undo snapshots (default 100). */
  capacity?: number;
  /** Coalesce edits within this window into one undo step (default 500ms). */
  groupDelayMs?: number;
};

/**
 * Snapshot stack for controlled form drafts (knowledge entry, etc.).
 * Call `pushBeforeChange(current)` before applying a user edit; use
 * `beginRemoteApply`/`endRemoteApply` around loads so they do not enter history.
 */
export function createDraftHistory<T>(options: DraftHistoryOptions = {}) {
  const capacity = options.capacity ?? 100;
  const groupDelayMs = options.groupDelayMs ?? 500;
  const undoStack: T[] = [];
  const redoStack: T[] = [];
  let lastPushAt = 0;
  let remote = false;

  function clear() {
    undoStack.length = 0;
    redoStack.length = 0;
    lastPushAt = 0;
  }

  function beginRemoteApply() {
    remote = true;
  }

  function endRemoteApply() {
    remote = false;
  }

  function canUndo() {
    return undoStack.length > 0;
  }

  function canRedo() {
    return redoStack.length > 0;
  }

  function pushBeforeChange(current: T, clone: (value: T) => T) {
    if (remote) {
      return;
    }
    const now = Date.now();
    if (undoStack.length > 0 && now - lastPushAt < groupDelayMs) {
      lastPushAt = now;
      return;
    }
    undoStack.push(clone(current));
    if (undoStack.length > capacity) {
      undoStack.shift();
    }
    redoStack.length = 0;
    lastPushAt = now;
  }

  function undo(
    current: T,
    clone: (value: T) => T,
  ): T | null {
    const previous = undoStack.pop();
    if (!previous) {
      return null;
    }
    redoStack.push(clone(current));
    lastPushAt = 0;
    return previous;
  }

  function redo(
    current: T,
    clone: (value: T) => T,
  ): T | null {
    const next = redoStack.pop();
    if (!next) {
      return null;
    }
    undoStack.push(clone(current));
    lastPushAt = 0;
    return next;
  }

  return {
    clear,
    beginRemoteApply,
    endRemoteApply,
    canUndo,
    canRedo,
    pushBeforeChange,
    undo,
    redo,
  };
}

export type DraftHistory<T> = ReturnType<typeof createDraftHistory<T>>;
