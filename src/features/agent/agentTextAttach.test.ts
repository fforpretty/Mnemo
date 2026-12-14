import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllTextAttaches,
  formatTextAttachesForPrompt,
  getTextAttaches,
  MAX_AGENT_TEXT_ATTACHES,
  removeTextAttach,
  tryAttachText,
} from "./agentTextAttach";

describe("agentTextAttach", () => {
  beforeEach(() => {
    clearAllTextAttaches();
  });

  it("attaches up to max then rejects", () => {
    const session = "s1";
    for (let i = 0; i < MAX_AGENT_TEXT_ATTACHES; i += 1) {
      const result = tryAttachText(session, {
        text: `excerpt ${i}`,
        sourceLabel: "Ch",
      });
      expect(result.ok).toBe(true);
    }
    const overflow = tryAttachText(session, {
      text: "extra",
      sourceLabel: "Ch",
    });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.reason).toBe("max");
    }
    expect(getTextAttaches(session)).toHaveLength(3);
  });

  it("rejects empty and duplicate text", () => {
    expect(
      tryAttachText("s1", { text: "   ", sourceLabel: "Ch" }).ok,
    ).toBe(false);
    expect(
      tryAttachText("s1", { text: "hello", sourceLabel: "Ch" }).ok,
    ).toBe(true);
    const dup = tryAttachText("s1", { text: "hello", sourceLabel: "Ch" });
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.reason).toBe("duplicate");
    }
  });

  it("removes by id and formats prompt block", () => {
    const a = tryAttachText("s1", {
      text: "alpha",
      sourceLabel: "Song",
    });
    expect(a.ok).toBe(true);
    if (!a.ok) {
      return;
    }
    const id = a.attaches[0]!.id;
    expect(formatTextAttachesForPrompt(a.attaches)).toContain("alpha");
    expect(formatTextAttachesForPrompt(a.attaches)).toContain("Song");
    removeTextAttach("s1", id);
    expect(getTextAttaches("s1")).toHaveLength(0);
  });
});
