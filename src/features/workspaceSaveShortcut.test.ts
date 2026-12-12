import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pushDialogLayer,
  resetDialogLayerStackForTests,
} from "../components/dialogLayer";
import {
  handleWorkspaceSaveShortcutKeyDown,
  isImeCompositionKeyEvent,
  isWorkspaceSaveShortcutEvent,
  registerWorkspaceSaveShortcut,
  resetWorkspaceSaveShortcutsForTests,
  workspaceSaveShortcutSourceCount,
} from "./workspaceSaveShortcut";
import {
  resetEditorSessionForTests,
  setEditorFrozenForTests,
} from "./writing/editorSession";

function keyEvent(
  init: Partial<KeyboardEvent> & { key: string },
): KeyboardEvent {
  const preventDefault = vi.fn();
  return {
    key: init.key,
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    altKey: init.altKey ?? false,
    shiftKey: init.shiftKey ?? false,
    isComposing: init.isComposing ?? false,
    keyCode: init.keyCode ?? 0,
    defaultPrevented: init.defaultPrevented ?? false,
    preventDefault,
  } as unknown as KeyboardEvent;
}

afterEach(() => {
  resetWorkspaceSaveShortcutsForTests();
  resetDialogLayerStackForTests();
  resetEditorSessionForTests();
});

describe("isWorkspaceSaveShortcutEvent", () => {
  it("matches Ctrl+S and Meta+S without other modifiers", () => {
    expect(
      isWorkspaceSaveShortcutEvent(
        keyEvent({ key: "s", ctrlKey: true }),
      ),
    ).toBe(true);
    expect(
      isWorkspaceSaveShortcutEvent(
        keyEvent({ key: "S", metaKey: true }),
      ),
    ).toBe(true);
  });

  it("rejects Shift/Alt combinations and other keys", () => {
    expect(
      isWorkspaceSaveShortcutEvent(
        keyEvent({ key: "s", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(false);
    expect(
      isWorkspaceSaveShortcutEvent(
        keyEvent({ key: "s", ctrlKey: true, altKey: true }),
      ),
    ).toBe(false);
    expect(
      isWorkspaceSaveShortcutEvent(keyEvent({ key: "k", ctrlKey: true })),
    ).toBe(false);
  });
});

describe("handleWorkspaceSaveShortcutKeyDown", () => {
  it("does nothing when no workspace source is registered", () => {
    const event = keyEvent({ key: "s", ctrlKey: true });
    expect(handleWorkspaceSaveShortcutKeyDown(event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("prevents default and saves when canSave is true", () => {
    const save = vi.fn();
    registerWorkspaceSaveShortcut("chapter", {
      canSave: () => true,
      save,
    });
    const event = keyEvent({ key: "s", ctrlKey: true });
    expect(handleWorkspaceSaveShortcutKeyDown(event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("prevents default but skips save when not dirty", () => {
    const save = vi.fn();
    registerWorkspaceSaveShortcut("knowledge", {
      canSave: () => false,
      save,
    });
    const event = keyEvent({ key: "s", ctrlKey: true });
    expect(handleWorkspaceSaveShortcutKeyDown(event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it("ignores IME composition", () => {
    const save = vi.fn();
    registerWorkspaceSaveShortcut("chapter", {
      canSave: () => true,
      save,
    });
    const composing = keyEvent({
      key: "s",
      ctrlKey: true,
      isComposing: true,
    });
    expect(isImeCompositionKeyEvent(composing)).toBe(true);
    expect(handleWorkspaceSaveShortcutKeyDown(composing)).toBe(false);
    expect(save).not.toHaveBeenCalled();

    const imeCode = keyEvent({ key: "s", ctrlKey: true, keyCode: 229 });
    expect(handleWorkspaceSaveShortcutKeyDown(imeCode)).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("prevents default but does not save while a dialog layer is open", () => {
    const save = vi.fn();
    registerWorkspaceSaveShortcut("chapter", {
      canSave: () => true,
      save,
    });
    pushDialogLayer();
    const event = keyEvent({ key: "s", ctrlKey: true });
    expect(handleWorkspaceSaveShortcutKeyDown(event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("prevents default but does not save while the editor is frozen", () => {
    setEditorFrozenForTests(true);
    const save = vi.fn();
    registerWorkspaceSaveShortcut("chapter", {
      canSave: () => true,
      save,
    });
    const event = keyEvent({ key: "s", ctrlKey: true });
    expect(handleWorkspaceSaveShortcutKeyDown(event)).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it("clears registration", () => {
    registerWorkspaceSaveShortcut("chapter", {
      canSave: () => true,
      save: () => undefined,
    });
    expect(workspaceSaveShortcutSourceCount()).toBe(1);
    registerWorkspaceSaveShortcut("chapter", null);
    expect(workspaceSaveShortcutSourceCount()).toBe(0);
  });
});
