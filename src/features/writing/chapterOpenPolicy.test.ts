import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveFirstMarkdownAccept } from "./chapterDirtyGate";
import {
  createChapterSaveController,
  type ChapterSaveController,
} from "./chapterSaveController";

/**
 * Non-React harness mirroring ChapterEditor Scheme A + save controller wiring
 * for Phase 6.3-B1 open / edit / undo / save behaviour.
 */
function createOpenHarness() {
  let draft = "";
  let baseline = "";
  let acceptChanges = false;
  let activityPending = false;
  const persistedWrites: string[] = [];

  const persist = vi.fn(async (snapshot: string) => {
    persistedWrites.push(snapshot);
    baseline = snapshot;
  });

  function attachController(): ChapterSaveController {
    return createChapterSaveController({
      debounceMs: 50,
      retryDelaysMs: [10, 20, 30],
      getDraft: () => draft,
      getBaseline: () => baseline,
      persist,
      onStatusChange: (status) => {
        if (status === "clean") {
          activityPending = false;
        }
      },
      onBaselineCommit: (snapshot) => {
        baseline = snapshot;
      },
    });
  }

  let controller: ChapterSaveController = attachController();

  function loadFromDb(content: string) {
    controller.cancel();
    controller = attachController();
    acceptChanges = false;
    activityPending = false;
    draft = content;
    baseline = content;
    persistedWrites.length = 0;
    persist.mockClear();
  }

  function firstOrLaterMarkdown(markdown: string) {
    if (!acceptChanges) {
      acceptChanges = true;
      const decision = resolveFirstMarkdownAccept(
        baseline,
        markdown,
        activityPending,
      );
      if (decision.kind === "hydrate") {
        draft = decision.markdown;
        baseline = decision.markdown;
        activityPending = false;
        return { kind: "hydrate" as const };
      }
      draft = decision.draft;
      activityPending = true;
      controller.schedule();
      return { kind: "diverged" as const };
    }
    draft = markdown;
    if (markdown !== baseline) {
      activityPending = true;
    }
    controller.schedule();
    return { kind: "edit" as const };
  }

  function markActivity() {
    activityPending = true;
  }

  function isDirty(): boolean {
    if (activityPending) {
      return true;
    }
    if (controller.needsPersist()) {
      return true;
    }
    return draft !== baseline;
  }

  return {
    loadFromDb,
    firstOrLaterMarkdown,
    markActivity,
    isDirty,
    getDraft: () => draft,
    getBaseline: () => baseline,
    persist,
    persistedWrites,
    getController: () => controller,
    saveNow: () => controller.saveNow(),
    flush: () => controller.flush(),
    cancel: () => controller.cancel(),
    needsPersist: () => controller.needsPersist(),
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("chapter open policy (Scheme A + save controller)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("identical first markdown stays clean and does not autosave", async () => {
    const h = createOpenHarness();
    h.loadFromDb("hello");
    expect(h.firstOrLaterMarkdown("hello")).toEqual({ kind: "hydrate" });
    expect(h.isDirty()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("serialize-only first markdown stays clean and does not autosave", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A-from-db");
    expect(h.firstOrLaterMarkdown("B-normalized")).toEqual({ kind: "hydrate" });
    expect(h.getBaseline()).toBe("B-normalized");
    expect(h.isDirty()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
    expect(h.persistedWrites).toEqual([]);
  });

  it("open-only leave leaves DB content unchanged (no persist)", async () => {
    const h = createOpenHarness();
    h.loadFromDb("persisted-A");
    h.firstOrLaterMarkdown("editor-B");
    expect(h.isDirty()).toBe(false);
    expect(h.needsPersist()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("edit after hydrate dirties and autosaves Milkdown markdown", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    h.firstOrLaterMarkdown("C-user-edit");
    expect(h.isDirty()).toBe(true);
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("C-user-edit");
    expect(h.getBaseline()).toBe("C-user-edit");
    expect(h.isDirty()).toBe(false);
  });

  it("undo back to editor baseline B is clean and does not save A/B drift", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    h.firstOrLaterMarkdown("C");
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledWith("C");

    // Simulate a fresh session after save would use C; for undo-before-save:
    const h2 = createOpenHarness();
    h2.loadFromDb("A");
    h2.firstOrLaterMarkdown("B");
    h2.firstOrLaterMarkdown("C");
    h2.firstOrLaterMarkdown("B");
    expect(h2.getDraft()).toBe("B");
    expect(h2.getBaseline()).toBe("B");
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(h2.persist).not.toHaveBeenCalled();
    expect(h2.isDirty()).toBe(false);
  });

  it("saveNow after edit commits new baseline", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    h.firstOrLaterMarkdown("C");
    const ok = await h.saveNow();
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledWith("C");
    expect(h.getBaseline()).toBe("C");
    expect(h.isDirty()).toBe(false);
  });

  it("save failure keeps retry/error behaviour", async () => {
    let attempts = 0;
    let draft = "";
    let baseline = "";
    const statuses: string[] = [];
    const persist = vi.fn(async () => {
      attempts += 1;
      if (attempts <= 3) {
        throw new Error("disk full");
      }
    });
    const controller = createChapterSaveController({
      debounceMs: 50,
      retryDelaysMs: [10, 20, 30],
      getDraft: () => draft,
      getBaseline: () => baseline,
      persist,
      onStatusChange: (s) => statuses.push(s),
      onBaselineCommit: (s) => {
        baseline = s;
      },
    });

    baseline = "B";
    draft = "B";
    const decision = resolveFirstMarkdownAccept("A", "B", false);
    expect(decision.kind).toBe("hydrate");

    draft = "C";
    controller.schedule();
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(statuses).toContain("error");

    await vi.advanceTimersByTimeAsync(10);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(20);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(30);
    await flushMicrotasks();
    expect(persist.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(baseline).toBe("C");
  });

  it("real dirty still needsPersist for chapter switch flush", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    expect(h.needsPersist()).toBe(false);
    h.firstOrLaterMarkdown("C");
    expect(h.needsPersist()).toBe(true);
    const ok = await h.flush();
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledWith("C");
  });

  it("serialize-only open is not dirty for window-close guard", () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    expect(h.isDirty()).toBe(false);
  });

  it("cancel/generation isolation: stale hydrate session does not persist", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.firstOrLaterMarkdown("B");
    h.firstOrLaterMarkdown("C");
    h.cancel();
    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("defense in depth: pre-accept activity with divergent export still schedules save", async () => {
    // B1-D makes this path unreachable via the editable gate; keep the
    // ChapterEditor/Scheme A fallback covered for safety.
    const h = createOpenHarness();
    h.loadFromDb("A");
    h.markActivity();
    expect(h.firstOrLaterMarkdown("C-early-edit")).toEqual({ kind: "diverged" });
    expect(h.isDirty()).toBe(true);
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledWith("C-early-edit");
  });

  it("Scheme A editable gate: without activity, A≠B open never schedules", async () => {
    const h = createOpenHarness();
    h.loadFromDb("A-sqlite");
    // Mirrors Milkdown starting non-editable so activity cannot be marked.
    expect(h.firstOrLaterMarkdown("B-normalized")).toEqual({ kind: "hydrate" });
    expect(h.isDirty()).toBe(false);
    h.firstOrLaterMarkdown("C-after-accept");
    expect(h.needsPersist()).toBe(true);
    await vi.advanceTimersByTimeAsync(50);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledWith("C-after-accept");
  });
});
