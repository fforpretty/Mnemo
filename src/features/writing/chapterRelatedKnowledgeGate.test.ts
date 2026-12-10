import { describe, expect, it } from "vitest";
import { createChapterRelatedKnowledgeGate } from "./chapterRelatedKnowledgeGate";

describe("createChapterRelatedKnowledgeGate", () => {
  it("closes dialog and invalidates tokens when chapter changes A→B", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const dialogToken = gate.beginDialogEntriesLoad();
    const relsToken = gate.beginRelationshipsLoad();

    const change = gate.setChapterId("chapter-b");

    expect(change.changed).toBe(true);
    expect(change.shouldCloseDialog).toBe(true);
    expect(change.shouldClearDialogTemp).toBe(true);
    expect(change.shouldLoadRelationships).toBe(true);
    expect(gate.isDialogEntriesTokenCurrent(dialogToken)).toBe(false);
    expect(gate.isRelationshipsTokenCurrent(relsToken)).toBe(false);
    expect(gate.matchesChapter("chapter-a")).toBe(false);
    expect(gate.matchesChapter("chapter-b")).toBe(true);
  });

  it("closes dialog when chapter changes during edit context A→B", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    // Edit does not start a dialog-entries load; switching still closes dialog.
    const change = gate.setChapterId("chapter-b");
    expect(change.shouldCloseDialog).toBe(true);
    expect(change.shouldClearDialogTemp).toBe(true);
  });

  it("invalidates in-flight entry selector loads after A→B", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const tokenA = gate.beginDialogEntriesLoad();

    gate.setChapterId("chapter-b");
    const tokenB = gate.beginDialogEntriesLoad();

    expect(gate.isDialogEntriesTokenCurrent(tokenA)).toBe(false);
    expect(gate.isDialogEntriesTokenCurrent(tokenB)).toBe(true);
    expect(gate.matchesChapter("chapter-a")).toBe(false);
  });

  it("blocks create/edit/delete UI updates after switch away from snapshot chapter", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const snapshot = "chapter-a";
    const relsToken = gate.beginRelationshipsLoad();

    gate.setChapterId("chapter-b");

    expect(gate.matchesChapter(snapshot)).toBe(false);
    expect(gate.isRelationshipsTokenCurrent(relsToken)).toBe(false);
    // New chapter load uses a fresh token and may update B only.
    const tokenB = gate.beginRelationshipsLoad();
    expect(gate.isRelationshipsTokenCurrent(tokenB)).toBe(true);
    expect(gate.matchesChapter("chapter-b")).toBe(true);
  });

  it("allows reload when returning to chapter A after visiting B", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const first = gate.beginRelationshipsLoad();

    gate.setChapterId("chapter-b");
    expect(gate.isRelationshipsTokenCurrent(first)).toBe(false);

    const back = gate.setChapterId("chapter-a");
    expect(back.changed).toBe(true);
    expect(back.shouldCloseDialog).toBe(true);
    expect(back.shouldLoadRelationships).toBe(true);
    expect(gate.matchesChapter("chapter-a")).toBe(true);

    const reload = gate.beginRelationshipsLoad();
    expect(gate.isRelationshipsTokenCurrent(reload)).toBe(true);
    expect(gate.isRelationshipsTokenCurrent(first)).toBe(false);
  });

  it("treats A→null like a switch that closes dialog and skips load", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const change = gate.setChapterId(null);
    expect(change.changed).toBe(true);
    expect(change.shouldCloseDialog).toBe(true);
    expect(change.shouldLoadRelationships).toBe(false);
    expect(gate.currentChapterId()).toBeNull();
  });

  it("no-ops when chapterId is unchanged", () => {
    const gate = createChapterRelatedKnowledgeGate("chapter-a");
    const token = gate.beginRelationshipsLoad();
    const change = gate.setChapterId("chapter-a");
    expect(change.changed).toBe(false);
    expect(change.shouldCloseDialog).toBe(false);
    expect(gate.isRelationshipsTokenCurrent(token)).toBe(true);
  });
});
