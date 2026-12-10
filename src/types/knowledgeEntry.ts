export type KnowledgeEntrySummary = {
  id: string;
  project_id: string;
  type_id: string;
  name: string;
  summary: string;
  custom_fields: string;
  created_at: string;
  updated_at: string;
};

export type KnowledgeEntry = KnowledgeEntrySummary & {
  content: string;
};

export type KnowledgeEntryDeletePreview = {
  name: string;
  relationship_count: number;
};
