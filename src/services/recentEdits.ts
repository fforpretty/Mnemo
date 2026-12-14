import { invokeCommand } from "./tauri";

export type RecentlyEditedChapter = {
  kind: "chapter";
  id: string;
  project_id: string;
  project_name: string;
  volume_id: string;
  title: string;
  updated_at: string;
};

export type RecentlyEditedKnowledgeEntry = {
  kind: "knowledge_entry";
  id: string;
  project_id: string;
  project_name: string;
  type_id: string;
  name: string;
  updated_at: string;
};

export type RecentlyEditedItem =
  | RecentlyEditedChapter
  | RecentlyEditedKnowledgeEntry;

export function listRecentlyEdited(
  limit?: number,
): Promise<RecentlyEditedItem[]> {
  return invokeCommand<RecentlyEditedItem[]>("list_recently_edited", {
    limit: limit ?? null,
  });
}

export function recentlyEditedTitle(item: RecentlyEditedItem): string {
  return item.kind === "chapter" ? item.title : item.name;
}
