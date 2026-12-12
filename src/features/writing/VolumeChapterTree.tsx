import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { getLocale, t, useT } from "../../i18n";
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
import {
  chapterDeleteConfirmMessage,
  volumeDeleteConfirmMessage,
} from "./writingLabels";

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
  | {
      kind: "create";
      volumeId: string;
      parentId: string | null;
      context:
        | { type: "child"; title: string }
        | { type: "root"; volumeTitle: string };
    }
  | { kind: "edit"; chapter: ChapterSummary };

export function VolumeChapterTree({
  projectId,
  selectedChapterId,
  onSelectChapter,
  onClearSelection,
}: VolumeChapterTreeProps) {
  const translate = useT();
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
    } catch {
      setError(t("errors.generic", getLocale()));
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
    } catch {
      setDialogError(t("errors.generic", getLocale()));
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
    } catch {
      setDialogError(t("errors.generic", getLocale()));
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
        volumeDeleteConfirmMessage(
          volume.title,
          preview.chapter_count,
          losesUnsavedDraft,
          getLocale(),
        ),
      );
      if (!confirmed) {
        return;
      }
      await deleteVolume(volume.id);
      if (clearsSelection) {
        onClearSelection();
      }
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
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
        chapterDeleteConfirmMessage(
          chapter.title,
          preview.chapter_count,
          losesUnsavedDraft,
          getLocale(),
        ),
      );
      if (!confirmed) {
        return;
      }
      await deleteChapter(chapter.id);
      if (clearsSelection) {
        onClearSelection();
      }
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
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
              aria-label={
                collapsed
                  ? translate("writing.tree.expand")
                  : translate("writing.tree.collapse")
              }
              disabled={!hasChildren}
              onClick={() =>
                setCollapsedChapters((current) => ({
                  ...current,
                  [chapter.id]: !current[chapter.id],
                }))
              }
            >
              {hasChildren ? (collapsed ? "\u25B8" : "\u25BE") : "\u00B7"}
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
                title={translate("writing.tree.moveUp")}
                onClick={() =>
                  void moveChapter(chapter.id, "up")
                    .then(refresh)
                    .catch(() => setError(t("errors.generic", getLocale())))
                }
              >
                ↑
              </button>
              <button
                type="button"
                title={translate("writing.tree.moveDown")}
                onClick={() =>
                  void moveChapter(chapter.id, "down")
                    .then(refresh)
                    .catch(() => setError(t("errors.generic", getLocale())))
                }
              >
                ↓
              </button>
              <button
                type="button"
                title={translate("writing.tree.addChild")}
                onClick={() => {
                  setDialogError(null);
                  setChapterDialog({
                    kind: "create",
                    volumeId,
                    parentId: chapter.id,
                    context: { type: "child", title: chapter.title },
                  });
                }}
              >
                +
              </button>
              <button
                type="button"
                title={translate("writing.tree.rename")}
                onClick={() => {
                  setDialogError(null);
                  setChapterDialog({ kind: "edit", chapter });
                }}
              >
                ✎
              </button>
              <button
                type="button"
                title={translate("common.delete")}
                onClick={() => void handleDeleteChapter(chapter)}
              >
                ×
              </button>
            </div>
          </div>
          {hasChildren && !collapsed
            ? renderChapterNodes(volumeId, chapter.id, depth + 1)
            : null}
        </div>
      );
    });
  }

  const chapterContextLabel =
    chapterDialog.kind === "create"
      ? chapterDialog.context.type === "child"
        ? translate("writing.tree.childOf", {
            title: chapterDialog.context.title,
          })
        : translate("writing.tree.rootIn", {
            title: chapterDialog.context.volumeTitle,
          })
      : chapterDialog.kind === "edit"
        ? translate("writing.tree.editing", {
            title: chapterDialog.chapter.title,
          })
        : "";

  return (
    <aside
      className="panel panel--rail volume-chapter-tree"
      aria-label={translate("writing.tree.aria")}
    >
      <div className="panel-toolbar">
        <PageHeader title={translate("writing.tree.title")} />
        <button
          type="button"
          onClick={() => {
            setDialogError(null);
            setVolumeDialog({ kind: "create" });
          }}
        >
          {translate("writing.tree.newVolume")}
        </button>
      </div>

      {loading ? (
        <p className="status">{translate("writing.tree.loading")}</p>
      ) : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!loading && volumes.length === 0 ? (
        <EmptyState
          title={translate("writing.tree.empty.title")}
          description={translate("writing.tree.empty.description")}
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
                  {collapsed ? "\u25B8" : "\u25BE"}
                </button>
                <span className="tree-label tree-label--volume">
                  {volume.title}
                </span>
                <div className="tree-actions">
                  <button
                    type="button"
                    title={translate("writing.tree.moveUp")}
                    onClick={() =>
                      void moveVolume(volume.id, "up")
                        .then(refresh)
                        .catch(() =>
                          setError(t("errors.generic", getLocale())),
                        )
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    title={translate("writing.tree.moveDown")}
                    onClick={() =>
                      void moveVolume(volume.id, "down")
                        .then(refresh)
                        .catch(() =>
                          setError(t("errors.generic", getLocale())),
                        )
                    }
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    title={translate("writing.tree.addChapter")}
                    onClick={() => {
                      setDialogError(null);
                      setChapterDialog({
                        kind: "create",
                        volumeId: volume.id,
                        parentId: null,
                        context: { type: "root", volumeTitle: volume.title },
                      });
                    }}
                  >
                    +
                  </button>
                  <button
                    type="button"
                    title={translate("common.edit")}
                    onClick={() => {
                      setDialogError(null);
                      setVolumeDialog({ kind: "edit", volume });
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    title={translate("common.delete")}
                    onClick={() => void handleDeleteVolume(volume)}
                  >
                    ×
                  </button>
                </div>
              </div>
              {!collapsed ? (
                <div className="tree-children">
                  {(chaptersByParent.get(`${volume.id}::root`) ?? []).length ===
                  0 ? (
                    <p className="tree-empty">
                      {translate("writing.tree.noChapters")}
                    </p>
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
          initial={
            chapterDialog.kind === "edit" ? chapterDialog.chapter : null
          }
          contextLabel={chapterContextLabel}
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
