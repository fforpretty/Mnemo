import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createChapterSaveController,
  type ChapterSaveController,
  type ChapterSaveStatus,
} from "./chapterSaveController";

type Harness = {
  controller: ChapterSaveController;
  getDraft: () => string;
  setDraft: (value: string) => void;
  getBaseline: () => string;
  statuses: ChapterSaveStatus[];
  errors: Array<string | null>;
  persist: ReturnType<typeof vi.fn<(snapshot: string) => Promise<void>>>;
  edit: (value: string) => void;
};

function createHarness(options?: {
  persistImpl?: (snapshot: string) => Promise<void>;
  isAutosaveEnabled?: () => boolean;
}): Harness {
  let draft = "";
  let baseline = "";
  const statuses: ChapterSaveStatus[] = [];
  const errors: Array<string | null> = [];

  const persist = vi.fn(async (snapshot: string) => {
    if (options?.persistImpl) {
      await options.persistImpl(snapshot);
      return;
    }
  });

  const controller = createChapterSaveController({
    // Keep tests on a short, explicit debounce independent of product default.
    debounceMs: 800,
    getDraft: () => draft,
    getBaseline: () => baseline,
    persist,
    isAutosaveEnabled: options?.isAutosaveEnabled,
    onStatusChange: (status) => {
      statuses.push(status);
    },
    onError: (error) => {
      errors.push(error);
    },
    onBaselineCommit: (snapshot) => {
      baseline = snapshot;
    },
  });

  return {
    controller,
    getDraft: () => draft,
    setDraft: (value) => {
      draft = value;
    },
    getBaseline: () => baseline,
    statuses,
    errors,
    persist,
    edit(value: string) {
      draft = value;
      controller.schedule();
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("createChapterSaveController", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves only after the 800ms debounce", async () => {
    const h = createHarness();
    h.edit("a");

    await vi.advanceTimersByTimeAsync(799);
    expect(h.persist).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("a");
    expect(h.getBaseline()).toBe("a");
    expect(h.statuses.at(-1)).toBe("clean");
  });

  it("skips autosave when disabled but still allows saveNow", async () => {
    const h = createHarness({
      isAutosaveEnabled: () => false,
    });
    h.edit("draft");
    expect(h.statuses.at(-1)).toBe("dirty");

    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
    expect(h.statuses.at(-1)).toBe("dirty");

    const ok = await h.controller.saveNow();
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("draft");
    expect(h.statuses.at(-1)).toBe("clean");
  });

  it("resets debounce on continuous edits", async () => {
    const h = createHarness();
    h.edit("a");
    await vi.advanceTimersByTimeAsync(500);
    h.edit("ab");
    await vi.advanceTimersByTimeAsync(500);
    expect(h.persist).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(300);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("ab");
  });

  it("debounce expiry persists the latest snapshot only", async () => {
    const h = createHarness();
    h.edit("one");
    h.edit("two");
    h.edit("three");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("three");
  });

  it("saves latest content immediately after an in-flight save when edited mid-save", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = createHarness({
      persistImpl: async () => {
        await gate;
      },
    });

    h.edit("first");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenNthCalledWith(1, "first");

    h.edit("second");
    release();
    await flushMicrotasks();
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(2);
    expect(h.persist).toHaveBeenNthCalledWith(2, "second");
    expect(h.getBaseline()).toBe("second");
  });

  it("never runs two persists concurrently", async () => {
    let inflight = 0;
    let maxInflight = 0;
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let call = 0;

    const h = createHarness({
      persistImpl: async () => {
        call += 1;
        inflight += 1;
        maxInflight = Math.max(maxInflight, inflight);
        if (call === 1) {
          await firstGate;
        }
        inflight -= 1;
      },
    });

    h.edit("a");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    h.edit("b");
    void h.controller.saveNow();
    await flushMicrotasks();
    expect(maxInflight).toBe(1);
    releaseFirst();
    await flushMicrotasks();
    await flushMicrotasks();
    expect(maxInflight).toBe(1);
    expect(h.persist).toHaveBeenCalledTimes(2);
  });

  it("retries failed autosaves at 1s, 3s, and 8s", async () => {
    const h = createHarness({
      persistImpl: async () => {
        throw new Error("boom");
      },
    });

    h.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(999);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(3000);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(8000);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(4);
  });

  it("stops after three retries are exhausted", async () => {
    const h = createHarness({
      persistImpl: async () => {
        throw new Error("boom");
      },
    });

    h.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(1000);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(3000);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(8000);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(4);
    expect(h.statuses.at(-1)).toBe("error");

    await vi.advanceTimersByTimeAsync(60_000);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(4);
  });

  it("allows manual Retry after retries are exhausted", async () => {
    let shouldFail = true;
    const h = createHarness({
      persistImpl: async () => {
        if (shouldFail) {
          throw new Error("boom");
        }
      },
    });

    h.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(1000 + 3000 + 8000);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(4);
    expect(h.statuses.at(-1)).toBe("error");

    shouldFail = false;
    const ok = await h.controller.saveNow();
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledTimes(5);
    expect(h.getBaseline()).toBe("x");
    expect(h.statuses.at(-1)).toBe("clean");
  });

  it("reschedules autosave when the user edits after an error", async () => {
    let shouldFail = true;
    const h = createHarness({
      persistImpl: async () => {
        if (shouldFail) {
          throw new Error("boom");
        }
      },
    });

    h.edit("x");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.statuses.at(-1)).toBe("error");

    shouldFail = false;
    h.edit("xy");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenLastCalledWith("xy");
    expect(h.statuses.at(-1)).toBe("clean");
  });

  it("manual save cancels debounce and saves immediately", async () => {
    const h = createHarness();
    h.edit("draft");
    await vi.advanceTimersByTimeAsync(200);
    const ok = await h.controller.saveNow();
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledWith("draft");

    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);
  });

  it("flush waits for in-flight work and pending follow-up saves", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const h = createHarness({
      persistImpl: async () => {
        calls += 1;
        if (calls === 1) {
          await gate;
        }
      },
    });

    h.edit("one");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    h.edit("two");

    const flushPromise = h.controller.flush();
    await flushMicrotasks();
    release();
    const ok = await flushPromise;
    expect(ok).toBe(true);
    expect(h.persist).toHaveBeenCalledTimes(2);
    expect(h.getBaseline()).toBe("two");
  });

  it("cancel prevents pending timers from persisting", async () => {
    const h = createHarness();
    h.edit("x");
    h.controller.cancel();
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("ignores stale async results after cancel / new generation", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const h = createHarness({
      persistImpl: async () => {
        await gate;
      },
    });

    h.edit("old");
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(h.persist).toHaveBeenCalledTimes(1);

    h.controller.cancel();
    h.setDraft("");
    // Simulate a new session baseline/draft without scheduling.
    release();
    await flushMicrotasks();
    await flushMicrotasks();
    expect(h.getBaseline()).toBe("");
    expect(h.statuses.includes("clean")).toBe(false);
  });
});
