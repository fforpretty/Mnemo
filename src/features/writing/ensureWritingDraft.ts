import { createChapter, listChapters } from "../../services/chapters";
import { createVolume, listVolumes } from "../../services/volumes";
import type { ChapterSummary } from "../../types/chapter";

export type WritingDraftTitles = {
  /** Fallback volume title when the project has no volumes yet. */
  volume: string;
  /** Title for a newly created draft document. */
  chapter: string;
};

const ensureLocks = new Map<string, Promise<ChapterSummary>>();

/** Prefer the most recently updated chapter so reopen feels continuous. */
export function pickDefaultChapter(
  chapters: ChapterSummary[],
): ChapterSummary | null {
  if (chapters.length === 0) {
    return null;
  }
  return [...chapters].sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  )[0];
}

/**
 * Create a writable root document under an existing volume, or under a new
 * default volume when the project has none. Keeps the volume/chapter schema
 * while letting freeform writers start without a manual setup ritual.
 */
export async function createWritingDocument(
  projectId: string,
  titles: WritingDraftTitles,
): Promise<ChapterSummary> {
  const volumes = await listVolumes(projectId);
  const volume =
    volumes[0] ??
    (await createVolume({
      projectId,
      title: titles.volume,
    }));

  return createChapter({
    projectId,
    volumeId: volume.id,
    parentId: null,
    title: titles.chapter,
  });
}

async function ensureWritingDraftUnlocked(
  projectId: string,
  titles: WritingDraftTitles,
): Promise<ChapterSummary> {
  const existing = pickDefaultChapter(await listChapters(projectId));
  if (existing) {
    return existing;
  }
  // Re-check after the lock wait / before create to absorb races.
  const again = pickDefaultChapter(await listChapters(projectId));
  if (again) {
    return again;
  }
  return createWritingDocument(projectId, titles);
}

/**
 * Ensure the project has something to write in: reuse the latest chapter, or
 * create a default volume + untitled document when empty.
 * Concurrent calls for the same project share one in-flight promise.
 */
export async function ensureWritingDraft(
  projectId: string,
  titles: WritingDraftTitles,
): Promise<ChapterSummary> {
  const pending = ensureLocks.get(projectId);
  if (pending) {
    return pending;
  }

  const task = ensureWritingDraftUnlocked(projectId, titles).finally(() => {
    if (ensureLocks.get(projectId) === task) {
      ensureLocks.delete(projectId);
    }
  });
  ensureLocks.set(projectId, task);
  return task;
}
