export type ChapterStatus = "draft" | "in_progress" | "completed";

export type Chapter = {
  id: string;
  project_id: string;
  volume_id: string;
  parent_id: string | null;
  title: string;
  content: string;
  sort_order: number;
  status: ChapterStatus;
  word_count: number;
  created_at: string;
  updated_at: string;
};
