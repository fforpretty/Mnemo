import { describe, expect, it } from "vitest";
import {
  collectTextMatches,
  nextMatchIndex,
  prevMatchIndex,
  shiftMatchesAfterReplace,
} from "./editorFindReplace";

describe("collectTextMatches", () => {
  const nodes = [
    { text: "Hello Alice", pos: 1 },
    { text: " and alice again", pos: 20 },
  ];

  it("finds case-insensitive matches by default", () => {
    const matches = collectTextMatches(nodes, "alice");
    expect(matches).toEqual([
      { from: 7, to: 12 },
      { from: 25, to: 30 },
    ]);
  });

  it("respects caseSensitive", () => {
    expect(collectTextMatches(nodes, "alice", { caseSensitive: true })).toEqual([
      { from: 25, to: 30 },
    ]);
  });

  it("returns empty for blank query", () => {
    expect(collectTextMatches(nodes, "   ")).toEqual([]);
  });
});

describe("match navigation", () => {
  const matches = [
    { from: 2, to: 4 },
    { from: 10, to: 12 },
    { from: 20, to: 22 },
  ];

  it("nextMatchIndex wraps", () => {
    expect(nextMatchIndex(matches, 0)).toBe(0);
    expect(nextMatchIndex(matches, 11)).toBe(2);
    expect(nextMatchIndex(matches, 30)).toBe(0);
  });

  it("prevMatchIndex wraps", () => {
    expect(prevMatchIndex(matches, 15)).toBe(1);
    expect(prevMatchIndex(matches, 2)).toBe(2);
  });
});

describe("shiftMatchesAfterReplace", () => {
  it("drops replaced match and shifts later ones", () => {
    const matches = [
      { from: 2, to: 5 },
      { from: 10, to: 13 },
    ];
    expect(shiftMatchesAfterReplace(matches, matches[0]!, 1)).toEqual([
      { from: 8, to: 11 },
    ]);
  });
});
