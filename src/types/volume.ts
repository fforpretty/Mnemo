export type Volume = {
  id: string;
  project_id: string;
  title: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type DeletePreview = {
  chapter_count: number;
  relationship_count: number;
};

export type MoveDirection = "up" | "down";
