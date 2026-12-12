import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pushDialogLayer,
  resetDialogLayerStackForTests,
} from "../components/dialogLayer";
import {
  handleWorkspaceSearchShortcutKeyDown,
  isWorkspaceSearchShortcutEvent,
  resolveWorkspaceSearchShortcutAction,
} from "./workspaceSearchShortcut";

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

describe("resolveWorkspaceSearchShortcutAction", () => {
  it("ignores when search is unavailable", () => {
    expect(
      resolveWorkspaceSearchShortcutAction({
        searchAvailable: false,
        searchOpen: false,
        askAiOpen: false,
        dialogDepth: 0,
      }),
    ).toEqual({ kind: "ignore" });
  });

  it("opens when available and idle", () => {
    expect(
      resolveWorkspaceSearchShortcutAction({
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        dialogDepth: 0,
      }),
    ).toEqual({ kind: "open" });
  });

  it("focuses when search is already open", () => {
    expect(
      resolveWorkspaceSearchShortcutAction({
        searchAvailable: true,
        searchOpen: true,
        askAiOpen: false,
        dialogDepth: 1,
      }),
    ).toEqual({ kind: "focus" });
  });

  it("opens (switches) when Ask AI is open", () => {
    expect(
      resolveWorkspaceSearchShortcutAction({
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: true,
        dialogDepth: 1,
      }),
    ).toEqual({ kind: "open" });
  });

  it("ignores other dialogs when search is closed", () => {
    expect(
      resolveWorkspaceSearchShortcutAction({
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        dialogDepth: 1,
      }),
    ).toEqual({ kind: "ignore" });
  });
});

describe("handleWorkspaceSearchShortcutKeyDown", () => {
  it("opens search when available", () => {
    const openSearch = vi.fn();
    const focusSearchInput = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceSearchShortcutKeyDown(event, {
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        openSearch,
        focusSearchInput,
      }),
    ).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(openSearch).toHaveBeenCalledTimes(1);
    expect(focusSearchInput).not.toHaveBeenCalled();
  });

  it("does not preventDefault when unavailable", () => {
    const openSearch = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceSearchShortcutKeyDown(event, {
        searchAvailable: false,
        searchOpen: false,
        askAiOpen: false,
        openSearch,
        focusSearchInput: vi.fn(),
      }),
    ).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(openSearch).not.toHaveBeenCalled();
  });

  it("focuses without reopening when search is open", () => {
    const openSearch = vi.fn();
    const focusSearchInput = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceSearchShortcutKeyDown(event, {
        searchAvailable: true,
        searchOpen: true,
        askAiOpen: false,
        openSearch,
        focusSearchInput,
      }),
    ).toBe(true);
    expect(focusSearchInput).toHaveBeenCalledTimes(1);
    expect(openSearch).not.toHaveBeenCalled();
  });

  it("switches from Ask AI to Search", () => {
    const openSearch = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceSearchShortcutKeyDown(event, {
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: true,
        openSearch,
        focusSearchInput: vi.fn(),
      }),
    ).toBe(true);
    expect(openSearch).toHaveBeenCalledTimes(1);
  });

  it("ignores other dialogs without preventDefault", () => {
    pushDialogLayer();
    const openSearch = vi.fn();
    const event = keyEvent({ key: "k", ctrlKey: true });
    expect(
      handleWorkspaceSearchShortcutKeyDown(event, {
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        openSearch,
        focusSearchInput: vi.fn(),
      }),
    ).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(openSearch).not.toHaveBeenCalled();
  });

  it("ignores IME composition without preventDefault", () => {
    const openSearch = vi.fn();
    const composing = keyEvent({
      key: "k",
      ctrlKey: true,
      isComposing: true,
    });
    expect(
      handleWorkspaceSearchShortcutKeyDown(composing, {
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        openSearch,
        focusSearchInput: vi.fn(),
      }),
    ).toBe(false);
    expect(composing.preventDefault).not.toHaveBeenCalled();

    const imeCode = keyEvent({ key: "k", ctrlKey: true, keyCode: 229 });
    expect(
      handleWorkspaceSearchShortcutKeyDown(imeCode, {
        searchAvailable: true,
        searchOpen: false,
        askAiOpen: false,
        openSearch,
        focusSearchInput: vi.fn(),
      }),
    ).toBe(false);
    expect(imeCode.preventDefault).not.toHaveBeenCalled();
  });

  it("rejects Shift+Ctrl+K and Alt+Ctrl+K", () => {
    const openSearch = vi.fn();
    expect(
      handleWorkspaceSearchShortcutKeyDown(
        keyEvent({ key: "k", ctrlKey: true, shiftKey: true }),
        {
          searchAvailable: true,
          searchOpen: false,
          askAiOpen: false,
          openSearch,
          focusSearchInput: vi.fn(),
        },
      ),
    ).toBe(false);
    expect(
      handleWorkspaceSearchShortcutKeyDown(
        keyEvent({ key: "k", ctrlKey: true, altKey: true }),
        {
          searchAvailable: true,
          searchOpen: false,
          askAiOpen: false,
          openSearch,
          focusSearchInput: vi.fn(),
        },
      ),
    ).toBe(false);
    expect(openSearch).not.toHaveBeenCalled();
  });
});
