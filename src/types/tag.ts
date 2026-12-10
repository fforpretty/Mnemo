export type Tag = {
  id: string;
  project_id: string;
  name: string;
  created_at: string;
};

export type TagDeletePreview = {
  name: string;
  entry_count: number;
};
