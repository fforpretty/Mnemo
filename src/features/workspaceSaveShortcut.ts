import { dialogLayerDepth } from "../components/dialogLayer";
import { isEditorFrozen } from "./writing/editorSession";

export type WorkspaceSaveShortcutId = "chapter" | "knowledge";

export type WorkspaceSaveShortcutSource = {
  /** True when Ctrl+S should invoke `save` (dirty, writable, not busy). */
  canSave: () => boolean;
  /** Reuse the workspace's existing save entry (Save button / flush path). */
  save: () => void | Promise<void>;
};

const sources = new Map<WorkspaceSaveShortcutId, WorkspaceSaveShortcutSource>();

export function registerWorkspaceSaveShortcut(
  id: WorkspaceSaveShortcutId,
  source: WorkspaceSaveShortcutSource | null,
): void {
  if (source) {
    sources.set(id, source);
  } else {
    sources.delete(id);
  }
}

export function workspaceSaveShortcutSourceCount(): number {
  return sources.size;
}

/** Test helper. */
export function resetWorkspaceSaveShortcutsForTests(): void {
  sources.clear();
}

export function isWorkspaceSaveShortcutEvent(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) {
    return false;
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
    return false;
  }
  return event.key === "s" || event.key === "S";
}

export function isImeCompositionKeyEvent(event: KeyboardEvent): boolean {
  // keyCode 229 is the legacy signal for IME processing on Windows.
  return event.isComposing || event.keyCode === 229;
}

/**
 * Returns true when the event was handled as an app save shortcut
 * (default prevented). Save may still be a no-op when nothing is dirty.
 */
export function handleWorkspaceSaveShortcutKeyDown(event: KeyboardEvent): boolean {
  if (!isWorkspaceSaveShortcutEvent(event)) {
    return false;
  }
  if (isImeCompositionKeyEvent(event)) {
    return false;
  }
  if (sources.size === 0) {
    return false;
  }

  // Always block the WebView "Save Page" dialog while a workspace is mounted.
  event.preventDefault();

  if (dialogLayerDepth() > 0) {
    return true;
  }
  if (isEditorFrozen()) {
    return true;
  }

  for (const source of sources.values()) {
    if (!source.canSave()) {
      continue;
    }
    void source.save();
  }
  return true;
}

export function installWorkspaceSaveShortcut(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    handleWorkspaceSaveShortcutKeyDown(event);
  };
  window.addEventListener("keydown", onKeyDown);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
  };
}
