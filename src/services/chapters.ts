import type { Chapter } from "../types/chapter";
import type { DeletePreview, MoveDirection } from "../types/volume";
import { invokeCommand } from "./tauri";

export function listChapters(projectId: string): Promise<Chapter[]> {
  return invokeCommand<Chapter[]>("list_chapters", { project_id: projectId });
}

export function createChapter(input: {
  projectId: string;
  volumeId: string;
  parentId?: string | null;
  title: string;
}): Promise<Chapter> {
  return invokeCommand<Chapter>("create_chapter", {
    project_id: input.projectId,
    volume_id: input.volumeId,
    parent_id: input.parentId ?? null,
    title: input.title,
  });
}

export function updateChapter(input: {
  id: string;
  title: string;
  parentId?: string | null;
}): Promise<Chapter> {
  return invokeCommand<Chapter>("update_chapter", {
    id: input.id,
    title: input.title,
    parent_id: input.parentId ?? null,
  });
}

export function previewDeleteChapter(id: string): Promise<DeletePreview> {
  return invokeCommand<DeletePreview>("preview_delete_chapter", { id });
}

export function deleteChapter(id: string): Promise<void> {
  return invokeCommand<void>("delete_chapter", { id });
}

export function moveChapter(id: string, direction: MoveDirection): Promise<Chapter> {
  return invokeCommand<Chapter>("move_chapter", { id, direction });
}
