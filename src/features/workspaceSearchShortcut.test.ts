import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pushDialogLayer,
  resetDialogLayerStackForTests,
} from "../components/dialogLayer";
import {
  handleWorkspaceAgentShortcutKeyDown,
  isWorkspaceSearchShortcutEvent,
  resolveWorkspaceAgentShortcutAction,
} from "./workspaceSearchShortcut";
import type { AppPage } from "../navigation/types";
import { isGlobalAgentPage } from "../layouts/appShellAgent";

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
  resetDialogLayerStackForTests();
});

describe("isWorkspaceSearchShortcutEvent", () => {
  it("matches Ctrl+K without extra modifiers", () => {
    expect(
      isWorkspaceSearchShortcutEvent(keyEvent({ key: "k", ctrlKey: true })),
    ).toBe(true);
    expect(
      isWorkspaceSearchShortcutEvent(keyEvent({ key: "K", ctrlKey: true })),
    ).toBe(true);
  });

  it("rejects Meta, Shift, Alt, and other keys", () => {
    expect(
      isWorkspaceSearchShortcutEvent(keyEvent({ key: "k", metaKey: true })),
    ).toBe(false);
    expect(
      isWorkspaceSearchShortcutEvent(
        keyEvent({ key: "k", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(false);
    expect(
      isWorkspaceSearchShortcutEvent(
        keyEvent({ key: "k", ctrlKey: true, altKey: true }),
      ),
    ).toBe(false);
    expect(
      isWorkspaceSearchShortcutEvent(keyEvent({ key: "s", ctrlKey: true })),
    ).toBe(false);
  });
});

describe("resolveWorkspaceAgentShortcutAction", () => {
  it("focuses on every Global Agent page (panel always visible)", () => {
    const pages: AppPage[] = ["home", "writing", "knowledge", "settings"];
    for (const page of pages) {
      expect(isGlobalAgentPage(page)).toBe(true);
      expect(
        resolveWorkspaceAgentShortcutAction({ dialogDepth: 0 }),
      ).toEqual({ kind: "focus" });
    }
  });

  it("ignores when a modal dialog is open", () => {
    expect(
      resolveWorkspaceAgentShortcutAction({ dialogDepth: 1 }),
    ).toEqual({ kind: "ignore" });
  });
});

describe("handleWorkspaceAgentShortcutKeyDown", () => {
  it("focuses the agent input", () => {
    const focusAgentInput = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceAgentShortcutKeyDown(event, { focusAgentInput }),
    ).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(focusAgentInput).toHaveBeenCalledTimes(1);
  });

  it("ignores modal dialogs without preventDefault", () => {
    pushDialogLayer();
    const focusAgentInput = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceAgentShortcutKeyDown(event, { focusAgentInput }),
    ).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(focusAgentInput).not.toHaveBeenCalled();
  });

  it("ignores IME composition without preventDefault", () => {
    const focusAgentInput = vi.fn();
    const composing = keyEvent({
      key: "k",
      ctrlKey: true,
      isComposing: true,
    });
    expect(
      handleWorkspaceAgentShortcutKeyDown(composing, { focusAgentInput }),
    ).toBe(false);
    expect(composing.preventDefault).not.toHaveBeenCalled();

    const imeCode = keyEvent({ key: "k", ctrlKey: true, keyCode: 229 });
    expect(
      handleWorkspaceAgentShortcutKeyDown(imeCode, { focusAgentInput }),
    ).toBe(false);
    expect(imeCode.preventDefault).not.toHaveBeenCalled();
  });

  it("rejects Shift+Ctrl+K and Alt+Ctrl+K", () => {
    const focusAgentInput = vi.fn();
    expect(
      handleWorkspaceAgentShortcutKeyDown(
        keyEvent({ key: "k", ctrlKey: true, shiftKey: true }),
        { focusAgentInput },
      ),
    ).toBe(false);
    expect(
      handleWorkspaceAgentShortcutKeyDown(
        keyEvent({ key: "k", ctrlKey: true, altKey: true }),
        { focusAgentInput },
      ),
    ).toBe(false);
    expect(focusAgentInput).not.toHaveBeenCalled();
  });
});
