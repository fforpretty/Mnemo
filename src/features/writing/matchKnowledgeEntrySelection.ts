export type NamedKnowledgeEntry = {
  id: string;
  name: string;
};

/** Normalize selection / entry names for equality checks. */
export function normalizeKnowledgeSelectionText(value: string): string {
  return value.replace(/\u00a0/g, " ").trim().replace(/\s+/g, " ");
}

/**
 * Exact name match for a writing selection against project knowledge entries.
 * Prefer case-sensitive hit; otherwise first case-insensitive match.
 */
export function matchKnowledgeEntryBySelection(
  selection: string,
  entries: readonly NamedKnowledgeEntry[],
): NamedKnowledgeEntry | null {
  const needle = normalizeKnowledgeSelectionText(selection);
  if (!needle || entries.length === 0) {
    return null;
  }
  const exact = entries.find(
    (entry) => normalizeKnowledgeSelectionText(entry.name) === needle,
  );
  if (exact) {
    return exact;
  }
  const lower = needle.toLocaleLowerCase();
  return (
    entries.find(
      (entry) =>
        normalizeKnowledgeSelectionText(entry.name).toLocaleLowerCase() ===
        lower,
    ) ?? null
  );
}
