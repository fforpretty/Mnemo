import type { Chapter, ChapterSummary } from "../types/chapter";
import type { DeletePreview, MoveDirection } from "../types/volume";
import { invokeCommand } from "./tauri";

export function listChapters(projectId: string): Promise<ChapterSummary[]> {
  return invokeCommand<ChapterSummary[]>("list_chapters", { projectId });
}

export function getChapter(id: string): Promise<Chapter> {
  return invokeCommand<Chapter>("get_chapter", { id });
}

export function createChapter(input: {
  projectId: string;
  volumeId: string;
  parentId?: string | null;
  title: string;
}): Promise<ChapterSummary> {
  return invokeCommand<ChapterSummary>("create_chapter", {
    projectId: input.projectId,
    volumeId: input.volumeId,
    parentId: input.parentId ?? null,
    title: input.title,
  });
}

export function updateChapter(input: {
  id: string;
  title: string;
  parentId?: string | null;
}): Promise<ChapterSummary> {
  return invokeCommand<ChapterSummary>("update_chapter", {
    id: input.id,
    title: input.title,
    parentId: input.parentId ?? null,
  });
}

export function saveChapterContent(input: {
  id: string;
  content: string;
}): Promise<Chapter> {
  return invokeCommand<Chapter>("save_chapter_content", {
    id: input.id,
    content: input.content,
  });
}

export function previewDeleteChapter(id: string): Promise<DeletePreview> {
  return invokeCommand<DeletePreview>("preview_delete_chapter", { id });
}

export function deleteChapter(id: string): Promise<void> {
  return invokeCommand<void>("delete_chapter", { id });
}

export function moveChapter(
  id: string,
  direction: MoveDirection,
): Promise<ChapterSummary> {
  return invokeCommand<ChapterSummary>("move_chapter", { id, direction });
}

export function reorderChapter(
  id: string,
  targetIndex: number,
): Promise<ChapterSummary> {
  return invokeCommand<ChapterSummary>("reorder_chapter", {
    id,
    targetIndex,
  });
}

export function relocateChapter(input: {
  id: string;
  volumeId: string;
  parentId?: string | null;
  targetIndex: number;
}): Promise<ChapterSummary> {
  return invokeCommand<ChapterSummary>("relocate_chapter", {
    id: input.id,
    volumeId: input.volumeId,
    parentId: input.parentId ?? null,
    targetIndex: input.targetIndex,
  });
}
