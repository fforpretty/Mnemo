/**
 * Scheme A: the first Milkdown markdownUpdated after load is treated as
 * hydration. If that payload already diverges from the SQLite baseline
 * (normalization or edits that landed before accept), keep the DB baseline
 * and require persist — never silently adopt the divergent text as clean.
 */
export function resolveFirstMarkdownAccept(
  loadedBaseline: string,
  incomingMarkdown: string,
):
  | { kind: "hydrate"; markdown: string }
  | { kind: "diverged"; draft: string; baseline: string } {
  if (incomingMarkdown === loadedBaseline) {
    return { kind: "hydrate", markdown: incomingMarkdown };
  }
  return {
    kind: "diverged",
    draft: incomingMarkdown,
    baseline: loadedBaseline,
  };
}
