import { describe, expect, it } from "vitest";
import { resolveFirstMarkdownAccept } from "./chapterDirtyGate";

describe("resolveFirstMarkdownAccept", () => {
  it("hydrates when Milkdown matches the loaded baseline (no activity)", () => {
    expect(resolveFirstMarkdownAccept("hello", "hello", false)).toEqual({
      kind: "hydrate",
      markdown: "hello",
    });
  });

  it("hydrates serialize-only divergence without user activity (no autosave path)", () => {
    const fromDb = "| 姓名 | 角色 |\n| --- | --- |";
    const fromEditor = "| 姓名  | 角色 |\n| --- | -- |";
    expect(resolveFirstMarkdownAccept(fromDb, fromEditor, false)).toEqual({
      kind: "hydrate",
      markdown: fromEditor,
    });
  });

  it("hydrates when activity happened but text still matches SQLite", () => {
    expect(resolveFirstMarkdownAccept("same", "same", true)).toEqual({
      kind: "hydrate",
      markdown: "same",
    });
  });

  it("marks diverged when user activity precedes a divergent first export", () => {
    expect(
      resolveFirstMarkdownAccept("from-db", "from-db\nuser-edit", true),
    ).toEqual({
      kind: "diverged",
      draft: "from-db\nuser-edit",
      baseline: "from-db",
    });
  });

  it("defaults hadUserActivity to false (open must not dirty on normalize)", () => {
    expect(resolveFirstMarkdownAccept("A", "B")).toEqual({
      kind: "hydrate",
      markdown: "B",
    });
  });
});

/**
 * Documents the ChapterEditor dirty contract around editor vs persisted text.
 * Dirty compares draft to the in-editor clean baseline (post-hydrate), not to
 * the original SQLite string after a serialize-only hydrate.
 */
describe("editor baseline dirty contract (Phase 6.3-B1)", () => {
  function isEditorDirty(draft: string, editorBaseline: string): boolean {
    return draft !== editorBaseline;
  }

  it("open A→B hydrate: editor baseline B is clean even when B !== A", () => {
    const persistedA = "A-from-sqlite";
    const editorB = "B-milkdown-normalized";
    const accept = resolveFirstMarkdownAccept(persistedA, editorB, false);
    expect(accept.kind).toBe("hydrate");
    if (accept.kind !== "hydrate") {
      return;
    }
    const editorBaseline = accept.markdown;
    expect(isEditorDirty(editorB, editorBaseline)).toBe(false);
    expect(editorBaseline).not.toBe(persistedA);
  });

  it("edit B→C is dirty; undo C→B is clean (DB may still be A)", () => {
    const editorBaseline = "B";
    expect(isEditorDirty("C", editorBaseline)).toBe(true);
    expect(isEditorDirty("B", editorBaseline)).toBe(false);
  });

  it("successful save of C replaces editor baseline", () => {
    let editorBaseline = "B";
    const saved = "C";
    editorBaseline = saved;
    expect(isEditorDirty("C", editorBaseline)).toBe(false);
    expect(isEditorDirty("B", editorBaseline)).toBe(true);
  });
});
