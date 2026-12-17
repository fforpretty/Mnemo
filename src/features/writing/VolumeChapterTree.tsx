import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import {
  shouldReloadOpenProjectSurface,
  subscribeAgentDataChanged,
} from "../agent/agentDataChanged";
import { getLocale, t, useT } from "../../i18n";
import {
  createChapter,
  deleteChapter,
  listChapters,
  previewDeleteChapter,
  relocateChapter,
  reorderChapter,
  updateChapter,
} from "../../services/chapters";
import {
  exportChapterPdf,
  exportProjectPdf,
} from "../../services/exportPdf";
import {
  createVolume,
  deleteVolume,
  listVolumes,
  previewDeleteVolume,
  reorderVolume,
  updateVolume,
} from "../../services/volumes";
import type { ChapterSummary } from "../../types/chapter";
import type { Volume } from "../../types/volume";
import {
  ChapterFormDialog,
  type ChapterFormValues,
} from "./ChapterFormDialog";
import { isEditorDirty } from "./editorSession";
import { ImportTextDialog } from "./ImportTextDialog";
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
  projectWritable?: boolean;
  selectedChapterId: string | null;
  /** Bump to force a structure reload (e.g. after external draft create). */
  reloadToken?: number;
  draftBusy?: boolean;
  onSelectChapter: (chapter: ChapterSummary | null) => void;
  /** Bypass unsaved guard after the selected chapter/volume was deleted. */
  onClearSelection: () => void;
  /** Notify Agent chapter-attach store when a chapter is deleted. */
  onChapterDeleted?: (chapterId: string) => void;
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

type DeleteConfirm =
  | { kind: "closed" }
  | {
      kind: "volume";
      volume: Volume;
      message: string;
      clearsSelection: boolean;
    }
  | {
      kind: "chapter";
      chapter: ChapterSummary;
      message: string;
      clearsSelection: boolean;
    };

type ChapterDrag =
  | {
      kind: "chapter";
      id: string;
      volumeId: string;
      parentId: string | null;
      fromIndex: number;
    }
  | {
      kind: "volume";
      id: string;
      fromIndex: number;
    };

type DropHint =
  | {
      kind: "chapter";
      volumeId: string;
      parentId: string | null;
      index: number;
    }
  | { kind: "volume"; index: number };

export function VolumeChapterTree({
  projectId,
  projectWritable = true,
  selectedChapterId,
  reloadToken = 0,
  draftBusy = false,
  onSelectChapter,
  onClearSelection,
  onChapterDeleted,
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
  const [exportBusy, setExportBusy] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [dragging, setDragging] = useState<ChapterDrag | null>(null);
  const [dropHint, setDropHint] = useState<DropHint | null>(null);
  /** Pointer-drag payload (HTML5 DnD is unreliable in Tauri WebView2). */
  const draggingRef = useRef<ChapterDrag | null>(null);
  const dropHintRef = useRef<DropHint | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm>({
    kind: "closed",
  });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const refreshGenerationRef = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++refreshGenerationRef.current;
    setLoading(true);
    setError(null);
    try {
      const [nextVolumes, nextChapters] = await Promise.all([
        listVolumes(projectId),
        listChapters(projectId),
      ]);
      if (generation !== refreshGenerationRef.current) {
        return;
      }
      setVolumes(nextVolumes);
      setChapters(nextChapters);
    } catch {
      if (generation !== refreshGenerationRef.current) {
        return;
      }
      setError(t("errors.generic", getLocale()));
    } finally {
      if (generation === refreshGenerationRef.current) {
        setLoading(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh, reloadToken]);

  // Subscribe directly so outline refresh does not depend solely on parent
  // outlineTick (e.g. while the pane was collapsed/unmounted mid-WRITE).
  useEffect(() => {
    let retryTimer: number | null = null;
    const unsubscribe = subscribeAgentDataChanged((detail) => {
      if (!shouldReloadOpenProjectSurface(detail, projectId)) {
        return;
      }
      void refresh();
      // Second pass after the Agent releases the DB lock / IPC settles.
      if (retryTimer != null) {
        window.clearTimeout(retryTimer);
      }
      retryTimer = window.setTimeout(() => {
        void refresh();
      }, 120);
    });
    return () => {
      unsubscribe();
      if (retryTimer != null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [projectId, refresh]);

  async function runExportProject() {
    setError(null);
    setExportBusy(true);
    try {
      const path = await save({
        title: translate("writing.export.dialogTitle"),
        filters: [
          {
            name: translate("writing.export.fileFilter"),
            extensions: ["pdf"],
          },
        ],
        defaultPath: `${translate("writing.export.defaultName")}.pdf`,
      });
      if (path === null) {
        return;
      }
      await exportProjectPdf(projectId, path);
    } catch {
      setError(translate("writing.export.failed"));
    } finally {
      setExportBusy(false);
    }
  }

  function clearDrag() {
    draggingRef.current = null;
    dropHintRef.current = null;
    setDragging(null);
    setDropHint(null);
    document.body.classList.remove("is-tree-reordering");
  }

  function setDropHintBoth(next: DropHint | null) {
    dropHintRef.current = next;
    setDropHint(next);
  }

  function beginPointerDrag(
    payload: ChapterDrag,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (event.button !== 0 || reorderBusy || draftBusy) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    draggingRef.current = payload;
    setDragging(payload);
    const initialHint: DropHint =
      payload.kind === "chapter"
        ? {
            kind: "chapter",
            volumeId: payload.volumeId,
            parentId: payload.parentId,
            index: payload.fromIndex,
          }
        : { kind: "volume", index: payload.fromIndex };
    setDropHintBoth(initialHint);
    document.body.classList.add("is-tree-reordering");
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updatePointerDropTarget(clientX: number, clientY: number) {
    const drag = draggingRef.current;
    if (!drag) {
      return;
    }
    const hit = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>("[data-tree-drop]");
    if (!hit) {
      return;
    }
    const kind = hit.dataset.treeKind;
    const index = Number(hit.dataset.treeIndex);
    if (!Number.isFinite(index)) {
      return;
    }
    if (drag.kind === "volume" && kind === "volume") {
      setDropHintBoth({ kind: "volume", index });
      return;
    }
    if (drag.kind !== "chapter") {
      return;
    }
    if (kind === "volume") {
      const volumeId = hit.dataset.treeVolumeId ?? "";
      const appendIndex = Number(hit.dataset.treeRootAppendIndex);
      if (!volumeId || !Number.isFinite(appendIndex)) {
        return;
      }
      setDropHintBoth({
        kind: "chapter",
        volumeId,
        parentId: null,
        index: appendIndex,
      });
      return;
    }
    if (kind === "chapter") {
      const volumeId = hit.dataset.treeVolumeId ?? "";
      const parentRaw = hit.dataset.treeParentId ?? "";
      const parentId = parentRaw === "" ? null : parentRaw;
      if (!volumeId) {
        return;
      }
      if (
        parentId !== null &&
        isChapterInSubtree(chapters, drag.id, parentId)
      ) {
        return;
      }
      setDropHintBoth({
        kind: "chapter",
        volumeId,
        parentId,
        index,
      });
    }
  }

  function finishPointerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = draggingRef.current;
    const hint = dropHintRef.current;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be released.
    }
    if (!drag || !hint) {
      clearDrag();
      return;
    }
    if (drag.kind === "chapter" && hint.kind === "chapter") {
      const sameGroup =
        drag.volumeId === hint.volumeId &&
        (drag.parentId ?? null) === (hint.parentId ?? null);
      if (sameGroup) {
        void commitChapterReorder(drag.id, drag.fromIndex, hint.index);
        return;
      }
      if (
        hint.parentId !== null &&
        isChapterInSubtree(chapters, drag.id, hint.parentId)
      ) {
        clearDrag();
        return;
      }
      void commitChapterRelocate(
        drag.id,
        hint.volumeId,
        hint.parentId,
        hint.index,
      );
      return;
    }
    if (drag.kind === "volume" && hint.kind === "volume") {
      void commitVolumeReorder(drag.id, drag.fromIndex, hint.index);
      return;
    }
    clearDrag();
  }

  async function commitChapterReorder(
    id: string,
    fromIndex: number,
    toIndex: number,
  ) {
    if (fromIndex === toIndex || reorderBusy) {
      clearDrag();
      return;
    }
    setReorderBusy(true);
    setError(null);
    try {
      await reorderChapter(id, toIndex);
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
    } finally {
      setReorderBusy(false);
      clearDrag();
    }
  }

  async function commitChapterRelocate(
    id: string,
    volumeId: string,
    parentId: string | null,
    toIndex: number,
  ) {
    if (reorderBusy) {
      clearDrag();
      return;
    }
    setReorderBusy(true);
    setError(null);
    try {
      await relocateChapter({
        id,
        volumeId,
        parentId,
        targetIndex: toIndex,
      });
      setCollapsedVolumes((current) => ({
        ...current,
        [volumeId]: false,
      }));
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
    } finally {
      setReorderBusy(false);
      clearDrag();
    }
  }

  async function commitVolumeReorder(id: string, fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex || reorderBusy) {
      clearDrag();
      return;
    }
    setReorderBusy(true);
    setError(null);
    try {
      await reorderVolume(id, toIndex);
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
    } finally {
      setReorderBusy(false);
      clearDrag();
    }
  }

  async function runExportChapter(chapter: ChapterSummary) {
    setError(null);
    setExportBusy(true);
    try {
      const path = await save({
        title: translate("writing.export.dialogTitle"),
        filters: [
          {
            name: translate("writing.export.fileFilter"),
            extensions: ["pdf"],
          },
        ],
        defaultPath: `${chapter.title || translate("writing.export.defaultName")}.pdf`,
      });
      if (path === null) {
        return;
      }
      await exportChapterPdf(chapter.id, path);
    } catch {
      setError(translate("writing.export.failed"));
    } finally {
      setExportBusy(false);
    }
  }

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

  async function requestDeleteVolume(volume: Volume) {
    try {
      const preview = await previewDeleteVolume(volume.id);
      const clearsSelection =
        selectedChapterId !== null &&
        chapters.some(
          (item) =>
            item.id === selectedChapterId && item.volume_id === volume.id,
        );
      const losesUnsavedDraft = clearsSelection && isEditorDirty();
      setDeleteConfirm({
        kind: "volume",
        volume,
        clearsSelection,
        message: volumeDeleteConfirmMessage(
          volume.title,
          preview.chapter_count,
          losesUnsavedDraft,
          getLocale(),
        ),
      });
    } catch {
      setError(t("errors.generic", getLocale()));
    }
  }

  async function requestDeleteChapter(chapter: ChapterSummary) {
    try {
      const preview = await previewDeleteChapter(chapter.id);
      const clearsSelection = isChapterInSubtree(
        chapters,
        chapter.id,
        selectedChapterId,
      );
      const losesUnsavedDraft = clearsSelection && isEditorDirty();
      setDeleteConfirm({
        kind: "chapter",
        chapter,
        clearsSelection,
        message: chapterDeleteConfirmMessage(
          chapter.title,
          preview.chapter_count,
          losesUnsavedDraft,
          getLocale(),
        ),
      });
    } catch {
      setError(t("errors.generic", getLocale()));
    }
  }

  async function runConfirmedDelete() {
    if (deleteConfirm.kind === "closed" || confirmBusy) {
      return;
    }
    setConfirmBusy(true);
    setError(null);
    try {
      if (deleteConfirm.kind === "volume") {
        await deleteVolume(deleteConfirm.volume.id);
      } else {
        const deletedId = deleteConfirm.chapter.id;
        await deleteChapter(deletedId);
        onChapterDeleted?.(deletedId);
      }
      if (deleteConfirm.clearsSelection) {
        onClearSelection();
      }
      setDeleteConfirm({ kind: "closed" });
      await refresh();
    } catch {
      setError(t("errors.generic", getLocale()));
    } finally {
      setConfirmBusy(false);
    }
  }

  function renderChapterNodes(volumeId: string, parentId: string | null, depth: number) {
    const key = `${volumeId}::${parentId ?? "root"}`;
    const nodes = chaptersByParent.get(key) ?? [];
    return nodes.map((chapter, index) => {
      const childKey = `${volumeId}::${chapter.id}`;
      const hasChildren = (chaptersByParent.get(childKey) ?? []).length > 0;
      const collapsed = Boolean(collapsedChapters[chapter.id]);
      const selected = selectedChapterId === chapter.id;
      const isDragging =
        dragging?.kind === "chapter" && dragging.id === chapter.id;
      const isDropTarget =
        dropHint?.kind === "chapter" &&
        dropHint.volumeId === volumeId &&
        dropHint.parentId === parentId &&
        dropHint.index === index &&
        dragging?.kind === "chapter" &&
        dragging.id !== chapter.id &&
        (dragging.volumeId !== volumeId ||
          (dragging.parentId ?? null) !== parentId ||
          dragging.fromIndex !== index);
      const rowClass = [
        "tree-row",
        selected ? "is-selected" : "",
        isDragging ? "is-dragging" : "",
        isDropTarget ? "is-drop-target" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return (
        <div key={chapter.id} className="tree-node" style={{ ["--depth" as string]: depth }}>
          <div
            className={rowClass}
            data-tree-drop=""
            data-tree-kind="chapter"
            data-tree-index={index}
            data-tree-volume-id={volumeId}
            data-tree-parent-id={parentId ?? ""}
          >
            {projectWritable ? (
              <button
                type="button"
                className="tree-drag-handle"
                title={translate("writing.tree.dragReorder")}
                aria-label={translate("writing.tree.dragReorder")}
                disabled={reorderBusy || draftBusy}
                onPointerDown={(event) => {
                  beginPointerDrag(
                    {
                      kind: "chapter",
                      id: chapter.id,
                      volumeId,
                      parentId,
                      fromIndex: index,
                    },
                    event,
                  );
                }}
                onPointerMove={(event) => {
                  if (!draggingRef.current) {
                    return;
                  }
                  updatePointerDropTarget(event.clientX, event.clientY);
                }}
                onPointerUp={(event) => {
                  finishPointerDrag(event);
                }}
                onPointerCancel={() => {
                  clearDrag();
                }}
              >
                <Icon name="grip" size={16} />
              </button>
            ) : null}
            {hasChildren ? (
              <button
                type="button"
                className="tree-toggle"
                aria-label={
                  collapsed
                    ? translate("writing.tree.expand")
                    : translate("writing.tree.collapse")
                }
                aria-expanded={!collapsed}
                onClick={() =>
                  setCollapsedChapters((current) => ({
                    ...current,
                    [chapter.id]: !current[chapter.id],
                  }))
                }
              >
                <Icon
                  name={collapsed ? "chevronRight" : "chevronDown"}
                  size={14}
                />
              </button>
            ) : (
              <span className="tree-toggle tree-toggle--leaf" aria-hidden="true" />
            )}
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
                className="icon-button"
                title={translate("writing.export.chapter")}
                aria-label={translate("writing.export.chapter")}
                disabled={exportBusy || draftBusy}
                onClick={() => void runExportChapter(chapter)}
              >
                <Icon name="download" size={14} />
              </button>
              {projectWritable ? (
                <>
                  <button
                    type="button"
                    className="icon-button"
                    title={translate("writing.tree.addChild")}
                    aria-label={translate("writing.tree.addChild")}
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
                    <Icon name="plus" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    title={translate("writing.tree.rename")}
                    aria-label={translate("writing.tree.rename")}
                    onClick={() => {
                      setDialogError(null);
                      setChapterDialog({ kind: "edit", chapter });
                    }}
                  >
                    <Icon name="pencil" size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-button icon-button--danger"
                    title={translate("common.delete")}
                    aria-label={translate("common.delete")}
                    onClick={() => void requestDeleteChapter(chapter)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </>
              ) : null}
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
      <div className="rail-toolbar">
        <h3 className="rail-title">{translate("writing.tree.title")}</h3>
        <div className="rail-toolbar__actions">
          <button
            type="button"
            className="icon-button"
            disabled={exportBusy || draftBusy || chapters.length === 0}
            title={translate("writing.export.project")}
            aria-label={translate("writing.export.project")}
            onClick={() => void runExportProject()}
          >
            <Icon name="download" size={15} />
          </button>
          {projectWritable ? (
            <>
              <button
                type="button"
                className="icon-button"
                disabled={draftBusy || volumes.length === 0}
                title={translate("writing.import.action")}
                aria-label={translate("writing.import.action")}
                onClick={() => setImportOpen(true)}
              >
                <Icon name="upload" size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={draftBusy}
                title={translate("writing.tree.newVolume")}
                aria-label={translate("writing.tree.newVolume")}
                onClick={() => {
                  setDialogError(null);
                  setVolumeDialog({ kind: "create" });
                }}
              >
                <Icon name="plus" size={15} />
              </button>
            </>
          ) : null}
        </div>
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
        {volumes.map((volume, volumeIndex) => {
          const collapsed = Boolean(collapsedVolumes[volume.id]);
          const rootChapters =
            chaptersByParent.get(`${volume.id}::root`) ?? [];
          const rootAppendIndex = rootChapters.length;
          const isDragging =
            dragging?.kind === "volume" && dragging.id === volume.id;
          const isVolumeReorderTarget =
            dropHint?.kind === "volume" &&
            dropHint.index === volumeIndex &&
            dragging?.kind === "volume" &&
            dragging.id !== volume.id;
          const isChapterIntoVolumeTarget =
            dropHint?.kind === "chapter" &&
            dropHint.volumeId === volume.id &&
            dropHint.parentId === null &&
            dropHint.index === rootAppendIndex &&
            dragging?.kind === "chapter" &&
            (dragging.volumeId !== volume.id ||
              dragging.parentId !== null);
          const volumeRowClass = [
            "tree-row",
            "tree-row--volume",
            isDragging ? "is-dragging" : "",
            isVolumeReorderTarget || isChapterIntoVolumeTarget
              ? "is-drop-target"
              : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <section key={volume.id} className="tree-volume">
              <div
                className={volumeRowClass}
                data-tree-drop=""
                data-tree-kind="volume"
                data-tree-index={volumeIndex}
                data-tree-root-append-index={rootAppendIndex}
                data-tree-volume-id={volume.id}
              >
                {projectWritable ? (
                  <button
                    type="button"
                    className="tree-drag-handle"
                    title={translate("writing.tree.dragReorder")}
                    aria-label={translate("writing.tree.dragReorder")}
                    disabled={reorderBusy || draftBusy}
                    onPointerDown={(event) => {
                      beginPointerDrag(
                        {
                          kind: "volume",
                          id: volume.id,
                          fromIndex: volumeIndex,
                        },
                        event,
                      );
                    }}
                    onPointerMove={(event) => {
                      if (!draggingRef.current) {
                        return;
                      }
                      updatePointerDropTarget(event.clientX, event.clientY);
                    }}
                    onPointerUp={(event) => {
                      finishPointerDrag(event);
                    }}
                    onPointerCancel={() => {
                      clearDrag();
                    }}
                  >
                    <Icon name="grip" size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="tree-toggle"
                  aria-expanded={!collapsed}
                  onClick={() =>
                    setCollapsedVolumes((current) => ({
                      ...current,
                      [volume.id]: !current[volume.id],
                    }))
                  }
                >
                  <Icon
                    name={collapsed ? "chevronRight" : "chevronDown"}
                    size={14}
                  />
                </button>
                <span className="tree-label tree-label--volume">
                  {volume.title}
                </span>
                {projectWritable ? (
                  <div className="tree-actions">
                    <button
                      type="button"
                      className="icon-button"
                      title={translate("writing.tree.addChapter")}
                      aria-label={translate("writing.tree.addChapter")}
                      onClick={() => {
                        setDialogError(null);
                        setChapterDialog({
                          kind: "create",
                          volumeId: volume.id,
                          parentId: null,
                          context: {
                            type: "root",
                            volumeTitle: volume.title,
                          },
                        });
                      }}
                    >
                      <Icon name="plus" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      title={translate("common.edit")}
                      aria-label={translate("common.edit")}
                      onClick={() => {
                        setDialogError(null);
                        setVolumeDialog({ kind: "edit", volume });
                      }}
                    >
                      <Icon name="pencil" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button icon-button--danger"
                      title={translate("common.delete")}
                      aria-label={translate("common.delete")}
                      onClick={() => void requestDeleteVolume(volume)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ) : null}
              </div>
              {!collapsed ? (
                <div className="tree-children">
                  {rootChapters.length === 0 ? (
                    <p
                      className={[
                        "tree-empty",
                        isChapterIntoVolumeTarget ? "is-drop-target" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      data-tree-drop=""
                      data-tree-kind="chapter"
                      data-tree-index={0}
                      data-tree-volume-id={volume.id}
                      data-tree-parent-id=""
                    >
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

      {deleteConfirm.kind !== "closed" ? (
        <ConfirmDialog
          title={
            deleteConfirm.kind === "volume"
              ? translate("writing.volume.deleteTitle")
              : translate("writing.chapter.deleteTitle")
          }
          message={deleteConfirm.message}
          confirmLabel={translate("common.delete")}
          busy={confirmBusy}
          danger
          onCancel={() => {
            if (!confirmBusy) {
              setDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void runConfirmedDelete()}
        />
      ) : null}

      {importOpen ? (
        <ImportTextDialog
          projectId={projectId}
          volumes={volumes}
          defaultVolumeId={
            chapters.find((c) => c.id === selectedChapterId)?.volume_id ??
            volumes[0]?.id ??
            null
          }
          onClose={() => setImportOpen(false)}
          onImported={(chapterIds) => {
            setImportOpen(false);
            void (async () => {
              await refresh();
              const firstId = chapterIds[0];
              if (!firstId) {
                return;
              }
              const rows = await listChapters(projectId);
              const created = rows.find((row) => row.id === firstId);
              if (created) {
                onSelectChapter(created);
              }
            })().catch(() =>
              setError(t("errors.generic", getLocale())),
            );
          }}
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
