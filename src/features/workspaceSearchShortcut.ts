import { dialogLayerDepth } from "../components/dialogLayer";
import { isImeCompositionKeyEvent } from "./workspaceSaveShortcut";

export type WorkspaceSearchShortcutContext = {
  searchAvailable: boolean;
  searchOpen: boolean;
  askAiOpen: boolean;
  openSearch: () => void;
  focusSearchInput: () => void;
};

export type WorkspaceSearchShortcutAction =
  | { kind: "ignore" }
  | { kind: "open" }
  | { kind: "focus" };

/**
 * Pure decision for Ctrl+K given app/dialog state.
 * Callers apply preventDefault only when action !== "ignore".
 */
export function resolveWorkspaceSearchShortcutAction(input: {
  searchAvailable: boolean;
  searchOpen: boolean;
  askAiOpen: boolean;
  dialogDepth: number;
}): WorkspaceSearchShortcutAction {
  if (!input.searchAvailable) {
    return { kind: "ignore" };
  }
  if (input.searchOpen) {
    return { kind: "focus" };
  }
  if (input.askAiOpen) {
    return { kind: "open" };
  }
  if (input.dialogDepth > 0) {
    return { kind: "ignore" };
  }
  return { kind: "open" };
}

export function isWorkspaceSearchShortcutEvent(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) {
    return false;
  }
  // Windows Ctrl+K only — do not treat Meta as primary for this slice.
  if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return false;
  }
  return event.key === "k" || event.key === "K";
}

/**
 * Returns true when Ctrl+K was handled (default prevented).
 */
export function handleWorkspaceSearchShortcutKeyDown(
  event: KeyboardEvent,
  context: WorkspaceSearchShortcutContext,
): boolean {
  if (!isWorkspaceSearchShortcutEvent(event)) {
    return false;
  }
  if (isImeCompositionKeyEvent(event)) {
    return false;
  }

  const action = resolveWorkspaceSearchShortcutAction({
    searchAvailable: context.searchAvailable,
    searchOpen: context.searchOpen,
    askAiOpen: context.askAiOpen,
    dialogDepth: dialogLayerDepth(),
  });

  if (action.kind === "ignore") {
    return false;
  }

  event.preventDefault();

  if (action.kind === "focus") {
    context.focusSearchInput();
    return true;
  }

  context.openSearch();
  return true;
}

export function installWorkspaceSearchShortcut(
  getContext: () => WorkspaceSearchShortcutContext,
): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    handleWorkspaceSearchShortcutKeyDown(event, getContext());
  };
  window.addEventListener("keydown", onKeyDown);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
  };
}
