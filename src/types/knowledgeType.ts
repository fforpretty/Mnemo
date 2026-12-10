export type KnowledgeType = {
  id: string;
  project_id: string | null;
  name: string;
  description: string;
  is_builtin: boolean;
  schema: string;
  created_at: string;
};

export type KnowledgeTypeDeletePreview = {
  entry_count: number;
};
