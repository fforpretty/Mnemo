export type ChapterStatus = "draft" | "in_progress" | "completed";

export type ChapterSummary = {
  id: string;
  project_id: string;
  volume_id: string;
  parent_id: string | null;
  title: string;
  sort_order: number;
  status: ChapterStatus;
  word_count: number;
  created_at: string;
  updated_at: string;
};

export type Chapter = ChapterSummary & {
  content: string;
};
