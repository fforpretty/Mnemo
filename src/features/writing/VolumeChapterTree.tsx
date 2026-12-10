import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { AppError } from "../../services/errors";
import {
  createChapter,
  deleteChapter,
  listChapters,
  moveChapter,
  previewDeleteChapter,
  updateChapter,
} from "../../services/chapters";
import {
  createVolume,
  deleteVolume,
  listVolumes,
  moveVolume,
  previewDeleteVolume,
  updateVolume,
} from "../../services/volumes";
import type { ChapterSummary } from "../../types/chapter";
import type { Volume } from "../../types/volume";
import {
  ChapterFormDialog,
  type ChapterFormValues,
} from "./ChapterFormDialog";
import { isEditorDirty } from "./editorSession";
import {
  VolumeFormDialog,
  type VolumeFormValues,
} from "./VolumeFormDialog";

type VolumeChapterTreeProps = {
  projectId: string;
  selectedChapterId: string | null;
  onSelectChapter: (chapter: ChapterSummary | null) => void;
  /** Bypass unsaved guard after the selected chapter/volume was deleted. */
  onClearSelection: () => void;
};

type VolumeDialog =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; volume: Volume };

type ChapterDialog =
  | { kind: "closed" }
  | { kind: "create"; volumeId: string; parentId: string | null; label: string }
  | { kind: "edit"; chapter: ChapterSummary };

export function VolumeChapterTree({
  projectId,
  selectedChapterId,
  onSelectChapter,
  onClearSelection,
}: VolumeChapterTreeProps) {
  const [volumes, setVolumes] = useState<Volume[]>([]);
  const [chapters, setChapters] = useState<ChapterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collapsedVolumes, setCollapsedVolumes] = useState<Record<string, boolean>>({});
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [volumeDialog, setVolumeDialog] = useState<VolumeDialog>({ kind: "closed" });
  const [chapterDialog, setChapterDialog] = useState<ChapterDialog>({ kind: "closed" });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextVolumes, nextChapters] = await Promise.all([
        listVolumes(projectId),
        listChapters(projectId),
      ]);
      setVolumes(nextVolumes);
      setChapters(nextChapters);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const chaptersByParent = useMemo(() => {
    const map = new Map<string, ChapterSummary[]>();
    for (const chapter of chapters) {
      const key = `${chapter.volume_id}::${chapter.parent_id ?? "root"}`;
      const list = map.get(key) ?? [];
      list.push(chapter);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title));
    }
    return map;
  }, [chapters]);

  async function handleVolumeSubmit(values: VolumeFormValues) {
    setDialogBusy(true);
    setDialogError(null);
    try {
      if (volumeDialog.kind === "create") {
        await createVolume({
          projectId,
          title: values.title,
          description: values.description,
        });
      } else if (volumeDialog.kind === "edit") {
        await updateVolume({
          id: volumeDialog.volume.id,
          title: values.title,
          description: values.description,
        });
      }
      setVolumeDialog({ kind: "closed" });
      await refresh();
    } catch (err) {
      setDialogError(formatError(err));
    } finally {
      setDialogBusy(false);
    }
  }

  async function handleChapterSubmit(values: ChapterFormValues) {
    setDialogBusy(true);
    setDialogError(null);
    try {
      if (chapterDialog.kind === "create") {
        await createChapter({
          projectId,
          volumeId: chapterDialog.volumeId,
          parentId: chapterDialog.parentId,
          title: values.title,
        });
      } else if (chapterDialog.kind === "edit") {
        await updateChapter({
          id: chapterDialog.chapter.id,
          title: values.title,
          parentId: chapterDialog.chapter.parent_id,
        });
      }
      setChapterDialog({ kind: "closed" });
      await refresh();
    } catch (err) {
      setDialogError(formatError(err));
    } finally {
      setDialogBusy(false);
    }
  }

  async function handleDeleteVolume(volume: Volume) {
    try {
      const preview = await previewDeleteVolume(volume.id);
      const clearsSelection =
        selectedChapterId !== null &&
        chapters.some(
          (item) =>
            item.id === selectedChapterId && item.volume_id === volume.id,
        );
      const losesUnsavedDraft = clearsSelection && isEditorDirty();
      const confirmed = window.confirm(
        `Delete volume “${volume.title}”? This will permanently remove ${preview.chapter_count} chapter(s) in this volume.` +
          (losesUnsavedDraft
            ? "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (already-saved content in SQLite for other chapters is unaffected; this volume’s chapters will be deleted)."
            : ""),
      );
      if (!confirmed) {
        return;
      }
      await deleteVolume(volume.id);
      if (clearsSelection) {
        onClearSelection();
      }
      await refresh();
    } catch (err) {
      setError(formatError(err));
    }
  }

  async function handleDeleteChapter(chapter: ChapterSummary) {
    try {
      const preview = await previewDeleteChapter(chapter.id);
      const clearsSelection = isChapterInSubtree(
        chapters,
        chapter.id,
        selectedChapterId,
      );
      const losesUnsavedDraft = clearsSelection && isEditorDirty();
      const confirmed = window.confirm(
        `Delete chapter “${chapter.title}”? This will permanently remove ${preview.chapter_count} chapter(s) including nested children.` +
          (losesUnsavedDraft
            ? "\n\nThe current chapter has unsaved Markdown. Confirming will discard that draft (content already saved in SQLite for chapters outside this delete is unaffected)."
            : ""),
      );
      if (!confirmed) {
        return;
      }
      await deleteChapter(chapter.id);
      if (clearsSelection) {
        onClearSelection();
      }
      await refresh();
    } catch (err) {
      setError(formatError(err));
    }
  }

  function renderChapterNodes(volumeId: string, parentId: string | null, depth: number) {
    const key = `${volumeId}::${parentId ?? "root"}`;
    const nodes = chaptersByParent.get(key) ?? [];
    return nodes.map((chapter) => {
      const childKey = `${volumeId}::${chapter.id}`;
      const hasChildren = (chaptersByParent.get(childKey) ?? []).length > 0;
      const collapsed = Boolean(collapsedChapters[chapter.id]);
      const selected = selectedChapterId === chapter.id;
      return (
        <div key={chapter.id} className="tree-node" style={{ ["--depth" as string]: depth }}>
          <div className={selected ? "tree-row is-selected" : "tree-row"}>
            <button
              type="button"
              className="tree-toggle"
              aria-label={collapsed ? "Expand" : "Collapse"}
              disabled={!hasChildren}
              onClick={() =>
                setCollapsedChapters((current) => ({
                  ...current,
                  [chapter.id]: !current[chapter.id],
                }))
              }
            >
              {hasChildren ? (collapsed ? "▸" : "▾") : "·"}
            </button>
            <button
              type="button"
              className="tree-label"
              onClick={() => onSelectChapter(chapter)}
            >
              {chapter.title}
            </button>
            <div className="tree-actions">
              <button
                type="button"
                title="Move up"
                onClick={() => void moveChapter(chapter.id, "up").then(refresh).catch((err) => setError(formatError(err)))}
              >
                ↑
              </button>
              <button
                type="button"
                title="Move down"
                onClick={() => void moveChapter(chapter.id, "down").then(refresh).catch((err) => setError(formatError(err)))}
              >
                ↓
              </button>
              <button
                type="button"
                title="Add child"
                onClick={() => {
                  setDialogError(null);
                  setChapterDialog({
                    kind: "create",
                    volumeId,
                    parentId: chapter.id,
                    label: `Child of “${chapter.title}”`,
                  });
                }}
              >
                +
              </button>
              <button
                type="button"
                title="Rename"
                onClick={() => {
                  setDialogError(null);
                  setChapterDialog({ kind: "edit", chapter });
                }}
              >
                ✎
              </button>
              <button
                type="button"
                title="Delete"
                onClick={() => void handleDeleteChapter(chapter)}
              >
                ×
              </button>
            </div>
          </div>
          {hasChildren && !collapsed ? renderChapterNodes(volumeId, chapter.id, depth + 1) : null}
        </div>
      );
    });
  }

  return (
    <aside className="panel panel--rail volume-chapter-tree" aria-label="Volumes and chapters">
      <div className="panel-toolbar">
        <PageHeader title="Volumes & chapters" description="Structure for this project." />
        <button
          type="button"
          onClick={() => {
            setDialogError(null);
            setVolumeDialog({ kind: "create" });
          }}
        >
          New volume
        </button>
      </div>

      {loading ? <p className="status">Loading structure…</p> : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!loading && volumes.length === 0 ? (
        <EmptyState
          title="No volumes yet"
          description="Create a volume, then add nested chapters underneath it."
        />
      ) : null}

      <div className="tree-list">
        {volumes.map((volume) => {
          const collapsed = Boolean(collapsedVolumes[volume.id]);
          return (
            <section key={volume.id} className="tree-volume">
              <div className="tree-row tree-row--volume">
                <button
                  type="button"
                  className="tree-toggle"
                  onClick={() =>
                    setCollapsedVolumes((current) => ({
                      ...current,
                      [volume.id]: !current[volume.id],
                    }))
                  }
                >
                  {collapsed ? "▸" : "▾"}
                </button>
                <span className="tree-label tree-label--volume">{volume.title}</span>
                <div className="tree-actions">
                  <button
                    type="button"
                    title="Move up"
                    onClick={() => void moveVolume(volume.id, "up").then(refresh).catch((err) => setError(formatError(err)))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    title="Move down"
                    onClick={() => void moveVolume(volume.id, "down").then(refresh).catch((err) => setError(formatError(err)))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    title="Add chapter"
                    onClick={() => {
                      setDialogError(null);
                      setChapterDialog({
                        kind: "create",
                        volumeId: volume.id,
                        parentId: null,
                        label: `Root chapter in “${volume.title}”`,
                      });
                    }}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    title="Edit"
                    onClick={() => {
                      setDialogError(null);
                      setVolumeDialog({ kind: "edit", volume });
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    onClick={() => void handleDeleteVolume(volume)}
                  >
                    ×
                  </button>
                </div>
              </div>
              {!collapsed ? (
                <div className="tree-children">
                  {(chaptersByParent.get(`${volume.id}::root`) ?? []).length === 0 ? (
                    <p className="tree-empty">No chapters in this volume.</p>
                  ) : (
                    renderChapterNodes(volume.id, null, 1)
                  )}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      {volumeDialog.kind !== "closed" ? (
        <VolumeFormDialog
          mode={volumeDialog.kind === "create" ? "create" : "edit"}
          initial={volumeDialog.kind === "edit" ? volumeDialog.volume : null}
          busy={dialogBusy}
          error={dialogError}
          onClose={() => {
            if (!dialogBusy) {
              setVolumeDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleVolumeSubmit}
        />
      ) : null}

      {chapterDialog.kind !== "closed" ? (
        <ChapterFormDialog
          mode={chapterDialog.kind === "create" ? "create" : "edit"}
          initial={chapterDialog.kind === "edit" ? chapterDialog.chapter : null}
          contextLabel={
            chapterDialog.kind === "create"
              ? chapterDialog.label
              : `Editing “${chapterDialog.chapter.title}”`
          }
          busy={dialogBusy}
          error={dialogError}
          onClose={() => {
            if (!dialogBusy) {
              setChapterDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleChapterSubmit}
        />
      ) : null}
    </aside>
  );
}

function isChapterInSubtree(
  chapters: ChapterSummary[],
  rootId: string,
  maybeId: string | null,
): boolean {
  if (!maybeId) {
    return false;
  }
  if (maybeId === rootId) {
    return true;
  }
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const seen = new Set<string>();
  let current = byId.get(maybeId);
  while (current?.parent_id) {
    if (seen.has(current.id)) {
      break;
    }
    seen.add(current.id);
    if (current.parent_id === rootId) {
      return true;
    }
    current = byId.get(current.parent_id);
  }
  return false;
}

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
