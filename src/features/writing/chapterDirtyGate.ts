/**
 * Scheme A (Phase 6.3-B1 / B1-D): the first Milkdown `markdownUpdated` after
 * load is hydration, not a user edit.
 *
 * Opening a chapter must never mark dirty / autosave merely because Milkdown
 * serializes Markdown differently from the SQLite string. The first export
 * becomes the in-editor clean baseline (for dirty + undo). The DB row is left
 * unchanged until the user actually edits and a normal save runs.
 *
 * B1-D keeps the ProseMirror surface non-editable until this first accept, so
 * `hadUserActivity` should normally be false. The flag remains as defense in
 * depth: if activity somehow precedes accept and the export diverges from the
 * loaded SQLite string, treat it as a real edit against that baseline.
 */
export function resolveFirstMarkdownAccept(
  loadedBaseline: string,
  incomingMarkdown: string,
  hadUserActivity = false,
):
  | { kind: "hydrate"; markdown: string }
  | { kind: "diverged"; draft: string; baseline: string } {
  if (!hadUserActivity) {
    // Identical or serialize-normalized — adopt editor text as clean baseline.
    return { kind: "hydrate", markdown: incomingMarkdown };
  }
  if (incomingMarkdown === loadedBaseline) {
    // Activity without a text change (e.g. cancelled IME) — stay clean.
    return { kind: "hydrate", markdown: incomingMarkdown };
  }
  return {
    kind: "diverged",
    draft: incomingMarkdown,
    baseline: loadedBaseline,
  };
}
