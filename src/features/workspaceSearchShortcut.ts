import { dialogLayerDepth } from "../components/dialogLayer";
import { isImeCompositionKeyEvent } from "./workspaceSaveShortcut";

export type WorkspaceAgentShortcutContext = {
  focusAgentInput: () => void;
};

/** @deprecated Use WorkspaceAgentShortcutContext */
export type WorkspaceSearchShortcutContext = WorkspaceAgentShortcutContext;

export type WorkspaceAgentShortcutAction =
  | { kind: "ignore" }
  | { kind: "focus" };

/**
 * Pure decision for Ctrl+K. Agent is always visible; shortcut only focuses input.
 */
export function resolveWorkspaceAgentShortcutAction(input: {
  dialogDepth: number;
}): WorkspaceAgentShortcutAction {
  if (input.dialogDepth > 0) {
    return { kind: "ignore" };
  }
  return { kind: "focus" };
}

/** @deprecated Use resolveWorkspaceAgentShortcutAction */
export function resolveWorkspaceSearchShortcutAction(input: {
  searchAvailable: boolean;
  searchOpen: boolean;
  askAiOpen: boolean;
  dialogDepth: number;
}): WorkspaceAgentShortcutAction {
  void input.searchAvailable;
  void input.searchOpen;
  void input.askAiOpen;
  return resolveWorkspaceAgentShortcutAction({
    dialogDepth: input.dialogDepth,
  });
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
export function handleWorkspaceAgentShortcutKeyDown(
  event: KeyboardEvent,
  context: WorkspaceAgentShortcutContext,
): boolean {
  if (!isWorkspaceSearchShortcutEvent(event)) {
    return false;
  }
  if (isImeCompositionKeyEvent(event)) {
    return false;
  }

  const action = resolveWorkspaceAgentShortcutAction({
    dialogDepth: dialogLayerDepth(),
  });

  if (action.kind === "ignore") {
    return false;
  }

  event.preventDefault();
  context.focusAgentInput();
  return true;
}

/** @deprecated Use handleWorkspaceAgentShortcutKeyDown */
export function handleWorkspaceSearchShortcutKeyDown(
  event: KeyboardEvent,
  context: {
    searchAvailable: boolean;
    searchOpen: boolean;
    askAiOpen: boolean;
    openSearch: () => void;
    focusSearchInput: () => void;
  },
): boolean {
  void context.searchAvailable;
  void context.searchOpen;
  void context.askAiOpen;
  void context.openSearch;
  return handleWorkspaceAgentShortcutKeyDown(event, {
    focusAgentInput: context.focusSearchInput,
  });
}

export function installWorkspaceSearchShortcut(
  getContext: () => WorkspaceAgentShortcutContext,
): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    handleWorkspaceAgentShortcutKeyDown(event, getContext());
  };
  window.addEventListener("keydown", onKeyDown);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
  };
}
