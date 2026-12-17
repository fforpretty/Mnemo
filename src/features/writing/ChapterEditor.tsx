import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { EmptyState } from "../../components/EmptyState";
import {
  shouldReloadChapterEditor,
  subscribeAgentDataChanged,
} from "../agent/agentDataChanged";
import { getLocale, t, useT } from "../../i18n";
import {
  getAutosaveDelayMs,
  subscribeAutosaveDelayMs,
} from "../../preferences/autosaveDelayStore";
import { getAutosaveEnabled } from "../../preferences/autosaveStore";
import { getChapter, saveChapterContent } from "../../services/chapters";
import { listKnowledgeEntries } from "../../services/knowledgeEntries";
import type { ChapterSummary } from "../../types/chapter";
import type { KnowledgeEntrySummary } from "../../types/knowledgeEntry";
import { resolveFirstMarkdownAccept } from "./chapterDirtyGate";
import {
  createChapterSaveController,
  type ChapterSaveController,
  type ChapterSaveStatus,
} from "./chapterSaveController";
import { registerWorkspaceSaveShortcut } from "../workspaceSaveShortcut";
import {
  isEditorFrozen,
  registerLeaveSource,
  requestScopedLeave,
  setEditorDirtyChecker,
  subscribeEditorFrozen,
} from "./editorSession";
import { MilkdownChapterEditor } from "./MilkdownChapterEditor";
import { editorSaveStatusLabel } from "./writingLabels";

type SaveStatus = "idle" | ChapterSaveStatus;

type EditorErrorState =
  | null
  | { kind: "invoke"; error: unknown }
  | { kind: "archived" }
  | { kind: "mismatch" };

export type ChapterEditorHandle = {
  /** Returns false if the switch was blocked or deferred to the unsaved dialog. */
  attemptSelectChapter: (next: ChapterSummary | null) => boolean;
  isDirty: () => boolean;
  /** Flush-save helper for workspace back navigation. */
  saveIfNeeded: () => Promise<boolean>;
  discardAndClear: () => void;
};

type ChapterEditorProps = {
  projectId: string;
  chapter: ChapterSummary | null;
  projectWritable: boolean;
  onSelectChapter: (next: ChapterSummary | null) => void;
  onStartWriting?: () => void;
  startWritingBusy?: boolean;
  /** Add a writing selection excerpt to Agent chat context. */
  onAddSelectionToChat?: (input: {
    text: string;
    sourceLabel: string;
    projectId: string;
    chapterId: string;
  }) => void;
  /** Jump to a knowledge entry that matches the current writing selection. */
  onOpenKnowledgeEntry?: (entryId: string) => void;
};

export const ChapterEditor = forwardRef<ChapterEditorHandle, ChapterEditorProps>(
  function ChapterEditor(
    {
      projectId,
      chapter,
      projectWritable,
      onSelectChapter,
      onStartWriting,
      startWritingBusy = false,
      onAddSelectionToChat,
      onOpenKnowledgeEntry,
    },
    ref,
  ) {
    const translate = useT();
    const [documentKey, setDocumentKey] = useState<string | null>(null);
    const [knowledgeEntries, setKnowledgeEntries] = useState<
      KnowledgeEntrySummary[]
    >([]);
    const [title, setTitle] = useState("");
    const [baseline, setBaseline] = useState("");
    const [draft, setDraft] = useState("");
    const [status, setStatus] = useState<SaveStatus>("idle");
    const [error, setError] = useState<EditorErrorState>(null);
    const [loading, setLoading] = useState(false);
    const [editorFrozen, setEditorFrozenState] = useState(isEditorFrozen);

    const activeChapterIdRef = useRef<string | null>(null);
    const loadTokenRef = useRef(0);
    const draftRef = useRef("");
    const baselineRef = useRef("");
    const statusRef = useRef<SaveStatus>("idle");
    const acceptChangesRef = useRef(false);
    /** True after local typing/IME before draft is known clean vs baseline. */
    const activityPendingRef = useRef(false);
    const switchInFlightRef = useRef(false);
    const projectWritableRef = useRef(projectWritable);
    const loadingRef = useRef(loading);
    const controllerRef = useRef<ChapterSaveController | null>(null);
    const onSelectChapterRef = useRef(onSelectChapter);
    onSelectChapterRef.current = onSelectChapter;
    projectWritableRef.current = projectWritable;
    loadingRef.current = loading;

    draftRef.current = draft;
    baselineRef.current = baseline;
    statusRef.current = status;

    useEffect(() => subscribeEditorFrozen(setEditorFrozenState), []);

    useEffect(() => {
      let cancelled = false;
      async function refreshEntries() {
        try {
          const rows = await listKnowledgeEntries({ projectId });
          if (!cancelled) {
            setKnowledgeEntries(rows);
          }
        } catch {
          if (!cancelled) {
            setKnowledgeEntries([]);
          }
        }
      }
      void refreshEntries();
      return subscribeAgentDataChanged((detail) => {
        if (
          detail.projectId != null &&
          detail.projectId !== projectId
        ) {
          return;
        }
        void refreshEntries();
      });
    }, [projectId]);

    const isDirtyStatus = useCallback(() => {
      if (activityPendingRef.current) {
        return true;
      }
      const controller = controllerRef.current;
      if (controller?.needsPersist()) {
        return true;
      }
      if (draftRef.current !== baselineRef.current) {
        return true;
      }
      const current = statusRef.current;
      return (
        current === "dirty" ||
        current === "saving" ||
        current === "error"
      );
    }, []);

    const discardDraftOnly = useCallback(() => {
      controllerRef.current?.cancel();
      acceptChangesRef.current = true;
      activityPendingRef.current = false;
      draftRef.current = baselineRef.current;
      setDraft(baselineRef.current);
      setStatus("clean");
      setError(null);
    }, []);

    const discardAndClear = useCallback(() => {
      loadTokenRef.current += 1;
      controllerRef.current?.cancel();
      acceptChangesRef.current = false;
      activityPendingRef.current = false;
      activeChapterIdRef.current = null;
      setDocumentKey(null);
      setTitle("");
      setBaseline("");
      setDraft("");
      draftRef.current = "";
      baselineRef.current = "";
      setStatus("idle");
      setError(null);
    }, []);

    const applyLoadedChapter = useCallback(
      (chapterId: string, chapterTitle: string, content: string) => {
        controllerRef.current?.cancel();
        acceptChangesRef.current = false;
        activityPendingRef.current = false;
        activeChapterIdRef.current = chapterId;
        setDocumentKey(`${chapterId}:${Date.now()}`);
        setTitle(chapterTitle);
        setBaseline(content);
        setDraft(content);
        draftRef.current = content;
        baselineRef.current = content;
        setStatus("clean");
        setError(null);
      },
      [],
    );

    const flushSave = useCallback(async (): Promise<boolean> => {
      if (!activeChapterIdRef.current) {
        return true;
      }
      if (!projectWritableRef.current) {
        setStatus("error");
        setError({ kind: "archived" });
        return false;
      }
      // Typing/IME may not have reached draft yet — do not pretend a flush succeeded.
      if (
        activityPendingRef.current &&
        draftRef.current === baselineRef.current
      ) {
        setStatus("dirty");
        return false;
      }
      const controller = controllerRef.current;
      if (!controller) {
        return !isDirtyStatus();
      }
      if (!controller.needsPersist()) {
        if (draftRef.current === baselineRef.current) {
          activityPendingRef.current = false;
          return true;
        }
        controller.schedule();
      }
      if (!controller.needsPersist()) {
        activityPendingRef.current = false;
        return draftRef.current === baselineRef.current;
      }
      return controller.flush();
    }, [isDirtyStatus]);

    const [autosaveDelayMs, setAutosaveDelayMs] = useState(() =>
      getAutosaveDelayMs(),
    );

    useEffect(() => subscribeAutosaveDelayMs(setAutosaveDelayMs), []);

    useEffect(() => {
      const controller = createChapterSaveController({
        debounceMs: autosaveDelayMs,
        isAutosaveEnabled: () => getAutosaveEnabled(),
        getDraft: () => draftRef.current,
        getBaseline: () => baselineRef.current,
        persist: async (snapshot) => {
          const chapterId = activeChapterIdRef.current;
          if (!chapterId) {
            throw new Error("No active chapter to save.");
          }
          if (!projectWritableRef.current) {
            throw new Error("Archived projects cannot be edited.");
          }
          const saved = await saveChapterContent({
            id: chapterId,
            content: snapshot,
          });
          // Title may change elsewhere; keep local title in sync when present.
          setTitle(saved.title);
        },
        onStatusChange: (next) => {
          if (next === "clean") {
            activityPendingRef.current = false;
          }
          setStatus(next);
        },
        onError: (err) => {
          setError(err == null ? null : { kind: "invoke", error: err });
        },
        onBaselineCommit: (snapshot) => {
          baselineRef.current = snapshot;
          setBaseline(snapshot);
        },
      });
      controllerRef.current = controller;
      return () => {
        controller.cancel();
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      };
    }, [autosaveDelayMs]);

    useEffect(() => {
      setEditorDirtyChecker(isDirtyStatus);
      registerLeaveSource("chapter", {
        isDirty: isDirtyStatus,
        flushSave,
        discard: discardAndClear,
      });
      registerWorkspaceSaveShortcut("chapter", {
        canSave: () => {
          if (isEditorFrozen()) {
            return false;
          }
          if (!projectWritableRef.current) {
            return false;
          }
          if (!activeChapterIdRef.current || loadingRef.current) {
            return false;
          }
          const current = statusRef.current;
          return (
            current === "dirty" ||
            current === "error" ||
            activityPendingRef.current ||
            draftRef.current !== baselineRef.current
          );
        },
        save: async () => {
          if (isEditorFrozen() || !projectWritableRef.current) {
            return;
          }
          await controllerRef.current?.saveNow();
        },
      });
      return () => {
        setEditorDirtyChecker(null);
        registerLeaveSource("chapter", null);
        registerWorkspaceSaveShortcut("chapter", null);
      };
    }, [discardAndClear, flushSave, isDirtyStatus]);

    useImperativeHandle(
      ref,
      () => ({
        attemptSelectChapter(next) {
          if (isEditorFrozen() || switchInFlightRef.current) {
            return false;
          }
          const currentId = activeChapterIdRef.current;
          if ((!next && !currentId) || next?.id === currentId) {
            onSelectChapterRef.current(next);
            return true;
          }
          if (!isDirtyStatus()) {
            onSelectChapterRef.current(next);
            return true;
          }
          switchInFlightRef.current = true;
          void (async () => {
            try {
              const allowed = await requestScopedLeave({
                isDirty: isDirtyStatus,
                flushSave,
                discard: discardDraftOnly,
              });
              if (allowed) {
                onSelectChapterRef.current(next);
              }
            } finally {
              switchInFlightRef.current = false;
            }
          })();
          return false;
        },
        isDirty: isDirtyStatus,
        async saveIfNeeded() {
          return flushSave();
        },
        discardAndClear,
      }),
      [discardAndClear, discardDraftOnly, flushSave, isDirtyStatus],
    );

    const reloadOpenChapterFromDb = useCallback(async () => {
      const chapterId = activeChapterIdRef.current;
      if (!chapterId) {
        return;
      }
      const token = ++loadTokenRef.current;
      controllerRef.current?.cancel();
      acceptChangesRef.current = false;
      activityPendingRef.current = false;
      try {
        const loaded = await getChapter(chapterId);
        if (token !== loadTokenRef.current) {
          return;
        }
        if (loaded.project_id !== projectId) {
          setError({ kind: "mismatch" });
          return;
        }
        applyLoadedChapter(loaded.id, loaded.title, loaded.content);
        setLoading(false);
      } catch (err) {
        if (token !== loadTokenRef.current) {
          return;
        }
        setError({ kind: "invoke", error: err });
        setStatus("error");
        setLoading(false);
      }
    }, [applyLoadedChapter, projectId]);

    useEffect(() => {
      return subscribeAgentDataChanged((detail) => {
        const chapterId = activeChapterIdRef.current;
        if (!chapterId) {
          return;
        }
        if (
          !shouldReloadChapterEditor(detail, {
            projectId,
            chapterId,
          })
        ) {
          return;
        }
        void reloadOpenChapterFromDb();
      });
    }, [projectId, reloadOpenChapterFromDb]);

    useEffect(() => {
      if (!chapter) {
        loadTokenRef.current += 1;
        controllerRef.current?.cancel();
        acceptChangesRef.current = false;
        activityPendingRef.current = false;
        activeChapterIdRef.current = null;
        setDocumentKey(null);
        setTitle("");
        setBaseline("");
        setDraft("");
        draftRef.current = "";
        baselineRef.current = "";
        setStatus("idle");
        setError(null);
        setLoading(false);
        return;
      }

      if (chapter.id === activeChapterIdRef.current) {
        setTitle(chapter.title);
        return;
      }

      const chapterId = chapter.id;
      const token = ++loadTokenRef.current;
      controllerRef.current?.cancel();
      acceptChangesRef.current = false;
      activityPendingRef.current = false;
      setLoading(true);
      setError(null);

      void (async () => {
        try {
          const loaded = await getChapter(chapterId);
          if (token !== loadTokenRef.current) {
            return;
          }
          if (loaded.project_id !== projectId) {
            setError({ kind: "mismatch" });
            setLoading(false);
            return;
          }
          applyLoadedChapter(loaded.id, loaded.title, loaded.content);
        } catch (err) {
          if (token !== loadTokenRef.current) {
            return;
          }
          setError({ kind: "invoke", error: err });
          setStatus("error");
        } finally {
          if (token !== loadTokenRef.current) {
            return;
          }
          setLoading(false);
        }
      })();
    }, [chapter, projectId, applyLoadedChapter]);

    function handleEditActivity() {
      if (editorFrozen || activeChapterIdRef.current === null) {
        return;
      }
      // Mark dirty intent even before Scheme A accept, so leave/switch cannot
      // race past IME / first markdownUpdated and drop ProseMirror edits.
      activityPendingRef.current = true;
      if (!acceptChangesRef.current) {
        return;
      }
      // Show Unsaved as soon as the user types / starts IME, even before markdownUpdated.
      setStatus((current) => (current === "saving" ? current : "dirty"));
    }

    function handleCompositionEnd() {
      if (
        editorFrozen ||
        !acceptChangesRef.current ||
        activeChapterIdRef.current === null
      ) {
        return;
      }
      // Defer so a same-turn markdownUpdated can update draft before we clear.
      queueMicrotask(() => {
        if (
          draftRef.current === baselineRef.current &&
          !controllerRef.current?.needsPersist()
        ) {
          activityPendingRef.current = false;
          setStatus((current) => (current === "saving" ? current : "clean"));
        }
      });
    }

    function handleMarkdownChange(markdown: string) {
      if (activeChapterIdRef.current === null) {
        return;
      }

      // Scheme A: first markdownUpdated is hydration, not a user edit.
      // Milkdown stays non-editable until this accept (B1-D), so activityPending
      // is normally false. Serialize-only divergence adopts editor text as the
      // clean baseline without autosave.
      if (!acceptChangesRef.current) {
        acceptChangesRef.current = true;
        const decision = resolveFirstMarkdownAccept(
          baselineRef.current,
          markdown,
          activityPendingRef.current,
        );
        if (decision.kind === "hydrate") {
          draftRef.current = decision.markdown;
          baselineRef.current = decision.markdown;
          setDraft(decision.markdown);
          setBaseline(decision.markdown);
          activityPendingRef.current = false;
          setStatus("clean");
          setError(null);
          return;
        }
        // Pre-accept keystrokes/IME produced a divergent export — keep the
        // loaded SQLite baseline and persist through the normal save path.
        draftRef.current = decision.draft;
        setDraft(decision.draft);
        activityPendingRef.current = true;
        setStatus("dirty");
        setError(null);
        controllerRef.current?.schedule();
        return;
      }

      if (editorFrozen) {
        return;
      }

      setDraft(markdown);
      draftRef.current = markdown;
      // Keep UI in sync immediately; controller also emits dirty/clean.
      if (markdown !== baselineRef.current) {
        activityPendingRef.current = true;
        setStatus((current) => (current === "saving" ? current : "dirty"));
      }
      controllerRef.current?.schedule();
    }

    async function handleManualSave() {
      if (editorFrozen) {
        return;
      }
      if (!projectWritableRef.current) {
        setStatus("error");
        setError({ kind: "archived" });
        return;
      }
      await controllerRef.current?.saveNow();
    }

    async function handleRetry() {
      if (editorFrozen) {
        return;
      }
      if (!projectWritableRef.current) {
        setStatus("error");
        setError({ kind: "archived" });
        return;
      }
      await controllerRef.current?.saveNow();
    }

    const statusLabel = editorSaveStatusLabel(status);

    const editingLocked = editorFrozen || !projectWritable;

    const canManualSave =
      Boolean(chapter) &&
      projectWritable &&
      !editorFrozen &&
      !loading &&
      status !== "saving" &&
      status !== "clean" &&
      status !== "idle";

    return (
      <section
        className="panel panel--editor"
        aria-label={translate("writing.editor.aria")}
      >
        <div className="panel-toolbar editor-header">
          <h3
            className={
              chapter ? "editor-title" : "editor-title editor-title--muted"
            }
          >
            {chapter
              ? title || chapter.title
              : translate("writing.editor.noChapter")}
          </h3>
          <div className="editor-header__actions">
            <span
              className={`editor-status editor-status--${status}`}
              aria-live="polite"
            >
              {statusLabel}
            </span>
            {status === "error" ? (
              <button
                type="button"
                disabled={!chapter || editingLocked || loading}
                onClick={() => void handleRetry()}
              >
                {translate("common.retry")}
              </button>
            ) : null}
            <button
              type="button"
              disabled={!canManualSave}
              onClick={() => void handleManualSave()}
            >
              {translate("common.save")}
            </button>
          </div>
        </div>

        {error ? (
          <p className="status status--error">
            {error.kind === "archived"
              ? translate("writing.editor.archivedError")
              : error.kind === "mismatch"
                ? translate("writing.editor.chapterMismatch")
                : formatEditorError(error.error)}
          </p>
        ) : null}

        {!projectWritable && chapter ? (
          <p className="status">{translate("writing.editor.archivedNotice")}</p>
        ) : null}

        {loading ? (
          <p className="status">{translate("writing.editor.loading")}</p>
        ) : null}

        {!chapter ? (
          <div className="editor-empty">
            <EmptyState
              title={translate("writing.editor.empty.title")}
              description={translate("writing.editor.empty.description")}
            />
            {onStartWriting ? (
              <button
                type="button"
                className="button--primary button--sm"
                disabled={startWritingBusy}
                onClick={onStartWriting}
              >
                {translate("writing.editor.startWriting")}
              </button>
            ) : null}
          </div>
        ) : documentKey && !loading ? (
          <MilkdownChapterEditor
            documentKey={documentKey}
            initialMarkdown={baseline}
            onMarkdownChange={handleMarkdownChange}
            onEditActivity={handleEditActivity}
            onAddSelectionToChat={
              onAddSelectionToChat && chapter
                ? (text) =>
                    onAddSelectionToChat({
                      text,
                      sourceLabel: title || chapter.title,
                      projectId,
                      chapterId: chapter.id,
                    })
                : undefined
            }
            knowledgeEntries={knowledgeEntries}
            onOpenKnowledgeEntry={onOpenKnowledgeEntry}
            onCompositionEnd={handleCompositionEnd}
            disabled={editingLocked}
          />
        ) : null}
      </section>
    );
  },
);

function formatEditorError(error: unknown): string {
  const locale = getLocale();
  if (error instanceof Error) {
    if (error.message === "Archived projects cannot be edited.") {
      return t("writing.editor.archivedError", locale);
    }
  }
  return t("errors.generic", locale);
}
