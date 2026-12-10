import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleCloseRequested,
  resetAppCloseGuardForTests,
} from "./appCloseGuard";
import {
  isEditorFrozen,
  registerEditorLeaveActions,
  requestAppClose,
  resetEditorSessionForTests,
  resolveLeavePrompt,
  setEditorDirtyChecker,
} from "./editorSession";

describe("app close protection via editorSession", () => {
  beforeEach(() => {
    resetEditorSessionForTests();
    resetAppCloseGuardForTests();
  });

  afterEach(() => {
    resetEditorSessionForTests();
    resetAppCloseGuardForTests();
  });

  it("allows close when clean (no dirty content)", async () => {
    setEditorDirtyChecker(() => false);
    const destroy = vi.fn(async () => undefined);
    const preventDefault = vi.fn();

    await handleCloseRequested({ preventDefault }, destroy);

    expect(preventDefault).not.toHaveBeenCalled();
    expect(destroy).not.toHaveBeenCalled(); // OS path lets Tauri destroy after handler
  });

  it("allows close when no chapter is open (leave actions absent, not dirty)", async () => {
    setEditorDirtyChecker(() => false);
    registerEditorLeaveActions(null);
    const allowed = await requestAppClose();
    expect(allowed).toBe(true);
    expect(isEditorFrozen()).toBe(false);
  });

  it("blocks direct close when dirty and waits for prompt", async () => {
    setEditorDirtyChecker(() => true);
    const flushSave = vi.fn(async () => true);
    const discard = vi.fn();
    registerEditorLeaveActions({
      isDirty: () => true,
      flushSave,
      discard,
    });

    const destroy = vi.fn(async () => undefined);
    const preventDefault = vi.fn();
    const closePromise = handleCloseRequested({ preventDefault }, destroy);

    await Promise.resolve();
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(isEditorFrozen()).toBe(true);
    expect(destroy).not.toHaveBeenCalled();

    resolveLeavePrompt("stay");
    await closePromise;

    expect(destroy).not.toHaveBeenCalled();
    expect(isEditorFrozen()).toBe(false);
    expect(flushSave).not.toHaveBeenCalled();
  });

  it("Save and quit flushes then destroys the window", async () => {
    let dirty = true;
    setEditorDirtyChecker(() => dirty);
    const flushSave = vi.fn(async () => {
      dirty = false;
      return true;
    });
    registerEditorLeaveActions({
      isDirty: () => dirty,
      flushSave,
      discard: vi.fn(),
    });

    const destroy = vi.fn(async () => undefined);
    const closePromise = handleCloseRequested(
      { preventDefault: vi.fn() },
      destroy,
    );

    await Promise.resolve();
    resolveLeavePrompt("save");
    await closePromise;

    expect(flushSave).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("keeps the window open when Save fails, then Retry succeeds", async () => {
    let dirty = true;
    let shouldFail = true;
    setEditorDirtyChecker(() => dirty);
    const flushSave = vi.fn(async () => {
      if (shouldFail) {
        return false;
      }
      dirty = false;
      return true;
    });
    registerEditorLeaveActions({
      isDirty: () => dirty,
      flushSave,
      discard: vi.fn(),
    });

    const destroy = vi.fn(async () => undefined);
    const closePromise = handleCloseRequested(
      { preventDefault: vi.fn() },
      destroy,
    );

    await Promise.resolve();
    resolveLeavePrompt("save");
    await Promise.resolve();
    await Promise.resolve();
    expect(flushSave).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();
    expect(isEditorFrozen()).toBe(true);

    shouldFail = false;
    resolveLeavePrompt("save");
    await closePromise;

    expect(flushSave).toHaveBeenCalledTimes(2);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("Discard and quit discards without flush and destroys", async () => {
    setEditorDirtyChecker(() => true);
    const flushSave = vi.fn(async () => true);
    const discard = vi.fn();
    registerEditorLeaveActions({
      isDirty: () => true,
      flushSave,
      discard,
    });

    const destroy = vi.fn(async () => undefined);
    const closePromise = handleCloseRequested(
      { preventDefault: vi.fn() },
      destroy,
    );

    await Promise.resolve();
    resolveLeavePrompt("discard");
    await closePromise;

    expect(discard).toHaveBeenCalledTimes(1);
    expect(flushSave).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("Stay leaves the window open and unfreezes the editor", async () => {
    setEditorDirtyChecker(() => true);
    registerEditorLeaveActions({
      isDirty: () => true,
      flushSave: vi.fn(async () => true),
      discard: vi.fn(),
    });

    const destroy = vi.fn(async () => undefined);
    const closePromise = handleCloseRequested(
      { preventDefault: vi.fn() },
      destroy,
    );

    await Promise.resolve();
    resolveLeavePrompt("stay");
    await closePromise;

    expect(destroy).not.toHaveBeenCalled();
    expect(isEditorFrozen()).toBe(false);
  });

  it("ignores repeated close requests while busy flushing", async () => {
    let releaseFlush!: () => void;
    const flushGate = new Promise<void>((resolve) => {
      releaseFlush = resolve;
    });

    setEditorDirtyChecker(() => true);
    registerEditorLeaveActions({
      isDirty: () => true,
      flushSave: async () => {
        await flushGate;
        return true;
      },
      discard: vi.fn(),
    });

    const destroy = vi.fn(async () => undefined);
    const first = handleCloseRequested({ preventDefault: vi.fn() }, destroy);
    await Promise.resolve();
    resolveLeavePrompt("save");
    await Promise.resolve();

    const secondPrevent = vi.fn();
    await handleCloseRequested({ preventDefault: secondPrevent }, destroy);
    expect(secondPrevent).toHaveBeenCalledTimes(1);
    expect(destroy).not.toHaveBeenCalled();

    releaseFlush();
    await first;
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it("treats autosave-retry dirty state as needing close protection", async () => {
    // Simulates needsPersist during retry: dirty checker true, flush eventually wins.
    setEditorDirtyChecker(() => true);
    const flushSave = vi.fn(async () => true);
    registerEditorLeaveActions({
      isDirty: () => true,
      flushSave,
      discard: vi.fn(),
    });

    const destroy = vi.fn(async () => undefined);
    const closePromise = handleCloseRequested(
      { preventDefault: vi.fn() },
      destroy,
    );
    await Promise.resolve();
    resolveLeavePrompt("save");
    await closePromise;

    expect(flushSave).toHaveBeenCalled();
    expect(destroy).toHaveBeenCalled();
  });
});
