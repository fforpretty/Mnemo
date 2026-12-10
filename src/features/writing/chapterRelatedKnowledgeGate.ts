/**
 * Token + chapter snapshot gate for ChapterRelatedKnowledgePanel async work.
 * Keeps chapter switches from applying stale dialog/list/busy updates.
 */
export type ChapterRelatedKnowledgeGate = {
  currentChapterId: () => string | null;
  /** Apply a chapter change. Returns whether UI should reset dialog/temp state and load. */
  setChapterId: (next: string | null) => ChapterIdChangeResult;
  beginRelationshipsLoad: () => number;
  beginDialogEntriesLoad: () => number;
  isRelationshipsTokenCurrent: (token: number) => boolean;
  isDialogEntriesTokenCurrent: (token: number) => boolean;
  /** True when the panel is still showing the chapter that started the op. */
  matchesChapter: (snapshotId: string) => boolean;
};

export type ChapterIdChangeResult = {
  changed: boolean;
  /** Always true when chapterId changes (including A→B and A→null). */
  shouldCloseDialog: boolean;
  shouldClearDialogTemp: boolean;
  shouldLoadRelationships: boolean;
  relationshipsToken: number;
  dialogEntriesToken: number;
};

export function createChapterRelatedKnowledgeGate(
  initialChapterId: string | null = null,
): ChapterRelatedKnowledgeGate {
  let chapterId: string | null = initialChapterId;
  let relationshipsToken = 0;
  let dialogEntriesToken = 0;

  return {
    currentChapterId: () => chapterId,

    setChapterId(next: string | null) {
      if (next === chapterId) {
        return {
          changed: false,
          shouldCloseDialog: false,
          shouldClearDialogTemp: false,
          shouldLoadRelationships: false,
          relationshipsToken,
          dialogEntriesToken,
        };
      }
      chapterId = next;
      relationshipsToken += 1;
      dialogEntriesToken += 1;
      return {
        changed: true,
        shouldCloseDialog: true,
        shouldClearDialogTemp: true,
        shouldLoadRelationships: next !== null,
        relationshipsToken,
        dialogEntriesToken,
      };
    },

    beginRelationshipsLoad() {
      relationshipsToken += 1;
      return relationshipsToken;
    },

    beginDialogEntriesLoad() {
      dialogEntriesToken += 1;
      return dialogEntriesToken;
    },

    isRelationshipsTokenCurrent(token: number) {
      return token === relationshipsToken;
    },

    isDialogEntriesTokenCurrent(token: number) {
      return token === dialogEntriesToken;
    },

    matchesChapter(snapshotId: string) {
      return chapterId === snapshotId;
    },
  };
}
