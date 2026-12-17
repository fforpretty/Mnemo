import { describe, expect, it } from "vitest";
import {
  matchKnowledgeEntryBySelection,
  normalizeKnowledgeSelectionText,
} from "./matchKnowledgeEntrySelection";

describe("normalizeKnowledgeSelectionText", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeKnowledgeSelectionText("  张  三\u00a0 ")).toBe("张 三");
  });
});

describe("matchKnowledgeEntryBySelection", () => {
  const entries = [
    { id: "1", name: "Alice" },
    { id: "2", name: "张三" },
    { id: "3", name: "Bob Smith" },
  ];

  it("matches exact names", () => {
    expect(matchKnowledgeEntryBySelection("张三", entries)?.id).toBe("2");
    expect(matchKnowledgeEntryBySelection("Alice", entries)?.id).toBe("1");
  });

  it("matches case-insensitively for latin names", () => {
    expect(matchKnowledgeEntryBySelection("alice", entries)?.id).toBe("1");
  });

  it("matches collapsed whitespace", () => {
    expect(matchKnowledgeEntryBySelection("  Bob   Smith ", entries)?.id).toBe(
      "3",
    );
  });

  it("returns null when no entry matches", () => {
    expect(matchKnowledgeEntryBySelection("Carol", entries)).toBeNull();
    expect(matchKnowledgeEntryBySelection("", entries)).toBeNull();
  });
});
