import type { RelationshipSuggestionView } from "../types/relationshipSuggestion";
import { invokeCommand } from "./tauri";

export function listEntryRelationshipSuggestions(
  entryId: string,
): Promise<RelationshipSuggestionView[]> {
  return invokeCommand<RelationshipSuggestionView[]>(
    "list_entry_relationship_suggestions",
    { entryId },
  );
}

export function recomputeEntryRelationshipSuggestions(
  entryId: string,
): Promise<RelationshipSuggestionView[]> {
  return invokeCommand<RelationshipSuggestionView[]>(
    "recompute_entry_relationship_suggestions",
    { entryId },
  );
}

export function listChapterRelationshipSuggestions(
  chapterId: string,
): Promise<RelationshipSuggestionView[]> {
  return invokeCommand<RelationshipSuggestionView[]>(
    "list_chapter_relationship_suggestions",
    { chapterId },
  );
}

export function recomputeChapterRelationshipSuggestions(
  chapterId: string,
): Promise<RelationshipSuggestionView[]> {
  return invokeCommand<RelationshipSuggestionView[]>(
    "recompute_chapter_relationship_suggestions",
    { chapterId },
  );
}

export function acceptRelationshipSuggestion(id: string): Promise<void> {
  return invokeCommand<void>("accept_relationship_suggestion", { id });
}

export function dismissRelationshipSuggestion(id: string): Promise<void> {
  return invokeCommand<void>("dismiss_relationship_suggestion", { id });
}
