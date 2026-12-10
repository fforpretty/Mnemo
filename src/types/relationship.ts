import type { ChapterSummary } from "./chapter";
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

/** Direction is relative to the list focus (chapter or entry API). */
export type ChapterEntryRelationshipView = {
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
  chapter: ChapterSummary;
  entry: KnowledgeEntrySummary;
};
