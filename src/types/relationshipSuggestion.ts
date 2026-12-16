import type { ChapterSummary } from "./chapter";
import type { KnowledgeEntrySummary } from "./knowledgeEntry";

export type RelationshipSuggestionStatus =
  | "pending"
  | "accepted"
  | "dismissed";

export type RelationshipSuggestionOrigin = "local" | "agent";

export type RelationshipSuggestionView = {
  id: string;
  project_id: string;
  focus_type: string;
  focus_id: string;
  source_type: string;
  source_id: string;
  target_type: string;
  target_id: string;
  suggested_type: string;
  reason_code: string;
  reason_params: Record<string, unknown>;
  score: number;
  signals: unknown;
  status: RelationshipSuggestionStatus;
  origin: RelationshipSuggestionOrigin;
  created_at: string;
  updated_at: string;
  counterpart_kind: "entry" | "chapter" | string;
  counterpart_entry: KnowledgeEntrySummary | null;
  counterpart_chapter: ChapterSummary | null;
};
