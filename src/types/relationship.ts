import type { KnowledgeEntrySummary } from "./knowledgeEntry";

export type RelationshipDirection = "outgoing" | "incoming";

export type EntryRelationshipView = {
  id: string;
  project_id: string;
  source_type: string;
  source_id: string;
  target_type: string;
  target_id: string;
  relationship_type: string;
  description: string;
  created_at: string;
  direction: RelationshipDirection;
  source_entry: KnowledgeEntrySummary;
  target_entry: KnowledgeEntrySummary;
};
