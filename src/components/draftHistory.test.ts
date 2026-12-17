import { describe, expect, it, vi } from "vitest";
import { createDraftHistory } from "./draftHistory";

describe("createDraftHistory", () => {
  it("undoes and redoes snapshots", () => {
    const history = createDraftHistory<string>({ groupDelayMs: 0 });
    history.pushBeforeChange("a", (v) => v);
    history.pushBeforeChange("b", (v) => v);
    expect(history.undo("c", (v) => v)).toBe("b");
    expect(history.undo("b", (v) => v)).toBe("a");
    expect(history.redo("a", (v) => v)).toBe("b");
  });

  it("coalesces rapid edits", () => {
    vi.useFakeTimers();
    const history = createDraftHistory<string>({ groupDelayMs: 500 });
    history.pushBeforeChange("a", (v) => v);
    vi.advanceTimersByTime(100);
    history.pushBeforeChange("b", (v) => v);
    expect(history.canUndo()).toBe(true);
    expect(history.undo("c", (v) => v)).toBe("a");
    vi.useRealTimers();
  });

  it("ignores remote applies", () => {
    const history = createDraftHistory<string>({ groupDelayMs: 0 });
    history.beginRemoteApply();
    history.pushBeforeChange("a", (v) => v);
    history.endRemoteApply();
    expect(history.canUndo()).toBe(false);
  });
});
