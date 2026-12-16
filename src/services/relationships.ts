import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
} from "../types/relationship";
import type { RelationshipGraphView } from "../types/relationshipGraph";
import { invokeCommand } from "./tauri";

export function listProjectRelationshipGraph(
  projectId: string,
  includeSuggestions = false,
): Promise<RelationshipGraphView> {
  return invokeCommand<RelationshipGraphView>(
    "list_project_relationship_graph",
    {
      projectId,
      includeSuggestions,
    },
  );
}

export function listEntryRelationships(
  entryId: string,
): Promise<EntryRelationshipView[]> {
  return invokeCommand<EntryRelationshipView[]>("list_entry_relationships", {
    entryId,
  });
}

export function createEntryRelationship(input: {
  sourceEntryId: string;
  targetEntryId: string;
  relationshipType: string;
  description?: string | null;
}): Promise<EntryRelationshipView> {
  return invokeCommand<EntryRelationshipView>("create_entry_relationship", {
    sourceEntryId: input.sourceEntryId,
    targetEntryId: input.targetEntryId,
    relationshipType: input.relationshipType,
    description: input.description ?? null,
  });
}

export function updateRelationship(input: {
  id: string;
  relationshipType: string;
  description: string;
}): Promise<EntryRelationshipView> {
  return invokeCommand<EntryRelationshipView>("update_relationship", {
    id: input.id,
    relationshipType: input.relationshipType,
    description: input.description,
  });
}

export function listChapterRelationships(
  chapterId: string,
): Promise<ChapterEntryRelationshipView[]> {
  return invokeCommand<ChapterEntryRelationshipView[]>(
    "list_chapter_relationships",
    { chapterId },
  );
}

/** Chapter↔Entry links for an entry. Direction is relative to the entry. */
export function listEntryChapterRelationships(
  entryId: string,
): Promise<ChapterEntryRelationshipView[]> {
  return invokeCommand<ChapterEntryRelationshipView[]>(
    "list_entry_chapter_relationships",
    { entryId },
  );
}

export function createChapterEntryRelationship(input: {
  chapterId: string;
  entryId: string;
  chapterIsSource: boolean;
  relationshipType: string;
  description?: string | null;
}): Promise<ChapterEntryRelationshipView> {
  return invokeCommand<ChapterEntryRelationshipView>(
    "create_chapter_entry_relationship",
    {
      chapterId: input.chapterId,
      entryId: input.entryId,
      chapterIsSource: input.chapterIsSource,
      relationshipType: input.relationshipType,
      description: input.description ?? null,
    },
  );
}

export function updateChapterEntryRelationship(input: {
  id: string;
  relationshipType: string;
  description: string;
}): Promise<ChapterEntryRelationshipView> {
  return invokeCommand<ChapterEntryRelationshipView>(
    "update_chapter_entry_relationship",
    {
      id: input.id,
      relationshipType: input.relationshipType,
      description: input.description,
    },
  );
}

export function deleteRelationship(id: string): Promise<void> {
  return invokeCommand<void>("delete_relationship", { id });
}
