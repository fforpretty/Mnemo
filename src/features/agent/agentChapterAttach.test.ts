import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllChapterAttaches,
  clearChapterAttaches,
  getChapterAttaches,
  MAX_AGENT_CHAPTER_ATTACHES,
  removeChapterAttach,
  removeChapterAttachEverywhere,
  tryAttachChapter,
} from "./agentChapterAttach";

describe("agentChapterAttach", () => {
  beforeEach(() => {
    clearAllChapterAttaches();
  });

  it("attaches up to max then rejects", () => {
    const session = "s1";
    for (let i = 0; i < MAX_AGENT_CHAPTER_ATTACHES; i += 1) {
      const result = tryAttachChapter(session, {
        projectId: "p1",
        chapterId: `c${i}`,
        title: `Chapter ${i}`,
      });
      expect(result.ok).toBe(true);
    }
    const overflow = tryAttachChapter(session, {
      projectId: "p1",
      chapterId: "c-extra",
      title: "Extra",
    });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.reason).toBe("max");
    }
    expect(getChapterAttaches(session)).toHaveLength(3);
  });

  it("rejects duplicates", () => {
    tryAttachChapter("s1", {
      projectId: "p1",
      chapterId: "c1",
      title: "One",
    });
    const dup = tryAttachChapter("s1", {
      projectId: "p1",
      chapterId: "c1",
      title: "One again",
    });
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.reason).toBe("duplicate");
    }
  });

  it("replaces list when attaching from another project", () => {
    tryAttachChapter("s1", {
      projectId: "p1",
      chapterId: "c1",
      title: "A",
    });
    tryAttachChapter("s1", {
      projectId: "p1",
      chapterId: "c2",
      title: "B",
    });
    const cross = tryAttachChapter("s1", {
      projectId: "p2",
      chapterId: "c9",
      title: "Other",
    });
    expect(cross.ok).toBe(true);
    expect(getChapterAttaches("s1")).toEqual([
      { projectId: "p2", chapterId: "c9", title: "Other" },
    ]);
  });

  it("removes per session and everywhere", () => {
    tryAttachChapter("s1", {
      projectId: "p1",
      chapterId: "c1",
      title: "A",
    });
    tryAttachChapter("s2", {
      projectId: "p1",
      chapterId: "c1",
      title: "A",
    });
    removeChapterAttach("s1", "c1");
    expect(getChapterAttaches("s1")).toEqual([]);
    expect(getChapterAttaches("s2")).toHaveLength(1);
    removeChapterAttachEverywhere("c1");
    expect(getChapterAttaches("s2")).toEqual([]);
    clearChapterAttaches("s2");
  });
});
