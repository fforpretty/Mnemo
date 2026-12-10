import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { AppError } from "../../services/errors";
import { getChapter, saveChapterContent } from "../../services/chapters";
import type { ChapterSummary } from "../../types/chapter";
import {
  createChapterSaveController,
  type ChapterSaveController,
  type ChapterSaveStatus,
} from "./chapterSaveController";
import {
  isEditorFrozen,
  registerLeaveSource,
  setEditorDirtyChecker,
  subscribeEditorFrozen,
} from "./editorSession";
import { MilkdownChapterEditor } from "./MilkdownChapterEditor";

type SaveStatus = "idle" | ChapterSaveStatus;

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
};

type PendingSwitch = {
  next: ChapterSummary | null;
};

export const ChapterEditor = forwardRef<ChapterEditorHandle, ChapterEditorProps>(
  function ChapterEditor(
    { projectId, chapter, projectWritable, onSelectChapter },
    ref,
  ) {
    const [documentKey, setDocumentKey] = useState<string | null>(null);
    const [title, setTitle] = useState("");
    const [baseline, setBaseline] = useState("");
    const [draft, setDraft] = useState("");
    const [status, setStatus] = useState<SaveStatus>("idle");
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(
      null,
    );
    const [editorFrozen, setEditorFrozenState] = useState(isEditorFrozen);

    const activeChapterIdRef = useRef<string | null>(null);
    const loadTokenRef = useRef(0);
    const draftRef = useRef("");
    const baselineRef = useRef("");
    const statusRef = useRef<SaveStatus>("idle");
    const acceptChangesRef = useRef(false);
    const projectWritableRef = useRef(projectWritable);
    const controllerRef = useRef<ChapterSaveController | null>(null);
    const onSelectChapterRef = useRef(onSelectChapter);
    onSelectChapterRef.current = onSelectChapter;
    projectWritableRef.current = projectWritable;

    draftRef.current = draft;
    baselineRef.current = baseline;
    statusRef.current = status;

    useEffect(() => subscribeEditorFrozen(setEditorFrozenState), []);

    const isDirtyStatus = useCallback(() => {
      const controller = controllerRef.current;
      if (controller?.needsPersist()) {
        return true;
      }
      const current = statusRef.current;
      return (
        current === "dirty" ||
        current === "saving" ||
        current === "error"
      );
    }, []);

    const discardAndClear = useCallback(() => {
      loadTokenRef.current += 1;
      controllerRef.current?.cancel();
      acceptChangesRef.current = false;
      activeChapterIdRef.current = null;
      setDocumentKey(null);
      setTitle("");
      setBaseline("");
      setDraft("");
      draftRef.current = "";
      baselineRef.current = "";
      setStatus("idle");
      setError(null);
      setPendingSwitch(null);
    }, []);

    const applyLoadedChapter = useCallback(
      (chapterId: string, chapterTitle: string, content: string) => {
        controllerRef.current?.cancel();
        acceptChangesRef.current = false;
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
        setError("Archived projects cannot be edited.");
        return false;
      }
      const controller = controllerRef.current;
      if (!controller) {
        return !isDirtyStatus();
      }
      if (!controller.needsPersist()) {
        return true;
      }
      return controller.flush();
    }, [isDirtyStatus]);

    useEffect(() => {
      const controller = createChapterSaveController({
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
          setStatus(next);
        },
        onError: (message) => {
          setError(message);
        },
        onBaselineCommit: (snapshot) => {
          baselineRef.current = snapshot;
          setBaseline(snapshot);
        },
        formatError,
      });
      controllerRef.current = controller;
      return () => {
        controller.cancel();
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      setEditorDirtyChecker(isDirtyStatus);
      registerLeaveSource("chapter", {
        isDirty: isDirtyStatus,
        flushSave,
        discard: discardAndClear,
      });
      return () => {
        setEditorDirtyChecker(null);
        registerLeaveSource("chapter", null);
      };
    }, [discardAndClear, flushSave, isDirtyStatus]);

    useImperativeHandle(
      ref,
      () => ({
        attemptSelectChapter(next) {
          if (isEditorFrozen()) {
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
          setPendingSwitch({ next });
          return false;
        },
        isDirty: isDirtyStatus,
        async saveIfNeeded() {
          return flushSave();
        },
        discardAndClear,
      }),
      [discardAndClear, flushSave, isDirtyStatus],
    );

    useEffect(() => {
      if (!chapter) {
        loadTokenRef.current += 1;
        controllerRef.current?.cancel();
        acceptChangesRef.current = false;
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
      setLoading(true);
      setError(null);

      void (async () => {
        try {
          const loaded = await getChapter(chapterId);
          if (token !== loadTokenRef.current) {
            return;
          }
          if (loaded.project_id !== projectId) {
            setError("Chapter does not belong to this project.");
            setLoading(false);
            return;
          }
          applyLoadedChapter(loaded.id, loaded.title, loaded.content);
        } catch (err) {
          if (token !== loadTokenRef.current) {
            return;
          }
          setError(formatError(err));
          setStatus("error");
        } finally {
          if (token !== loadTokenRef.current) {
            return;
          }
          setLoading(false);
        }
      })();
    }, [chapter, projectId, applyLoadedChapter]);

    async function handlePending(action: "save" | "discard" | "cancel") {
      if (!pendingSwitch) {
        return;
      }
      if (action === "cancel") {
        setPendingSwitch(null);
        return;
      }
      if (action === "discard") {
        controllerRef.current?.cancel();
        acceptChangesRef.current = false;
        setStatus("clean");
        setError(null);
        draftRef.current = baselineRef.current;
        setDraft(baselineRef.current);
        const next = pendingSwitch.next;
        setPendingSwitch(null);
        onSelectChapterRef.current(next);
        return;
      }
      const ok = await flushSave();
      if (!ok) {
        return;
      }
      const next = pendingSwitch.next;
      setPendingSwitch(null);
      onSelectChapterRef.current(next);
    }

    function handleEditActivity() {
      if (
        editorFrozen ||
        !acceptChangesRef.current ||
        activeChapterIdRef.current === null
      ) {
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
      // Cancelled IME with no committed change should not stay Unsaved.
      if (
        draftRef.current === baselineRef.current &&
        !controllerRef.current?.needsPersist()
      ) {
        setStatus((current) => (current === "saving" ? current : "clean"));
      }
    }

    function handleMarkdownChange(markdown: string) {
      if (activeChapterIdRef.current === null) {
        return;
      }

      // Scheme A: ignore Milkdown init / content hydration until accepting edits.
      if (!acceptChangesRef.current) {
        acceptChangesRef.current = true;
        draftRef.current = markdown;
        baselineRef.current = markdown;
        setDraft(markdown);
        setBaseline(markdown);
        setStatus("clean");
        setError(null);
        return;
      }

      if (editorFrozen) {
        return;
      }

      setDraft(markdown);
      draftRef.current = markdown;
      // Keep UI in sync immediately; controller also emits dirty/clean.
      if (markdown !== baselineRef.current) {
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
        setError("Archived projects cannot be edited.");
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
        setError("Archived projects cannot be edited.");
        return;
      }
      await controllerRef.current?.saveNow();
    }

    const statusLabel = (() => {
      switch (status) {
        case "clean":
          return "Saved";
        case "dirty":
          return "Unsaved";
        case "saving":
          return "Saving…";
        case "error":
          return "Save failed";
        default:
          return "No chapter";
      }
    })();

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
      <section className="panel panel--editor" aria-label="Editor">
        <div className="panel-toolbar editor-header">
          <PageHeader
            title={chapter ? title || chapter.title : "Editor"}
            description={
              chapter
                ? "Markdown autosaves to SQLite after you pause typing. You can also save manually."
                : "Select a chapter to edit its Markdown body."
            }
          />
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
                Retry
              </button>
            ) : null}
            <button
              type="button"
              disabled={!canManualSave}
              onClick={() => void handleManualSave()}
            >
              Save
            </button>
          </div>
        </div>

        {error ? <p className="status status--error">{error}</p> : null}

        {!projectWritable && chapter ? (
          <p className="status">This project is archived. Editing is disabled.</p>
        ) : null}

        {loading ? <p className="status">Loading chapter…</p> : null}

        {!chapter ? (
          <EmptyState
            title="Select a chapter"
            description="Choose a chapter from the tree to edit Markdown here."
          />
        ) : documentKey && !loading ? (
          <MilkdownChapterEditor
            documentKey={documentKey}
            initialMarkdown={baseline}
            onMarkdownChange={handleMarkdownChange}
            onEditActivity={handleEditActivity}
            onCompositionEnd={handleCompositionEnd}
            disabled={editingLocked}
          />
        ) : null}

        {pendingSwitch ? (
          <div className="dialog-backdrop" role="presentation">
            <div
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="unsaved-title"
            >
              <h2 id="unsaved-title" className="dialog__title">
                Unsaved changes
              </h2>
              <p>
                This chapter has unsaved Markdown. Save before switching, discard
                the draft, or cancel.
              </p>
              <div className="dialog__actions">
                <button type="button" onClick={() => void handlePending("save")}>
                  Save and switch
                </button>
                <button
                  type="button"
                  onClick={() => void handlePending("discard")}
                >
                  Discard and switch
                </button>
                <button
                  type="button"
                  onClick={() => void handlePending("cancel")}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  },
);

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
