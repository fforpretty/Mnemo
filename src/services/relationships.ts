import type { EntryRelationshipView } from "../types/relationship";
import { invokeCommand } from "./tauri";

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

export function deleteRelationship(id: string): Promise<void> {
  return invokeCommand<void>("delete_relationship", { id });
}
