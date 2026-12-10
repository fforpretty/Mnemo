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
  registerEditorLeaveActions,
  setEditorDirtyChecker,
} from "./editorSession";
import { MilkdownChapterEditor } from "./MilkdownChapterEditor";

type SaveStatus = "idle" | "clean" | "dirty" | "saving" | "error";

export type ChapterEditorHandle = {
  /** Returns false if the switch was blocked or deferred to the unsaved dialog. */
  attemptSelectChapter: (next: ChapterSummary | null) => boolean;
  isDirty: () => boolean;
  /** Save-and-leave helper for workspace back navigation. */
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
    const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(null);

    const activeChapterIdRef = useRef<string | null>(null);
    const loadTokenRef = useRef(0);
    const saveTokenRef = useRef(0);
    const draftRef = useRef("");
    const baselineRef = useRef("");
    const statusRef = useRef<SaveStatus>("idle");
    const savingRef = useRef(false);
    const onSelectChapterRef = useRef(onSelectChapter);
    onSelectChapterRef.current = onSelectChapter;

    draftRef.current = draft;
    baselineRef.current = baseline;
    statusRef.current = status;

    const isDirtyStatus = useCallback(
      () => statusRef.current === "dirty" || statusRef.current === "error",
      [],
    );

    const discardAndClear = useCallback(() => {
      loadTokenRef.current += 1;
      saveTokenRef.current += 1;
      savingRef.current = false;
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

    const saveCurrent = useCallback(async (): Promise<boolean> => {
      const chapterId = activeChapterIdRef.current;
      if (!chapterId || savingRef.current) {
        return false;
      }
      if (!projectWritable) {
        setStatus("error");
        setError("Archived projects cannot be edited.");
        return false;
      }

      const snapshot = draftRef.current;
      const token = ++saveTokenRef.current;
      savingRef.current = true;
      setStatus("saving");
      setError(null);

      try {
        const saved = await saveChapterContent({
          id: chapterId,
          content: snapshot,
        });
        if (
          token !== saveTokenRef.current ||
          activeChapterIdRef.current !== chapterId
        ) {
          return false;
        }
        setBaseline(snapshot);
        baselineRef.current = snapshot;
        if (draftRef.current === snapshot) {
          setStatus("clean");
        } else {
          setStatus("dirty");
        }
        setTitle(saved.title);
        return true;
      } catch (err) {
        if (
          token !== saveTokenRef.current ||
          activeChapterIdRef.current !== chapterId
        ) {
          return false;
        }
        setStatus("error");
        setError(formatError(err));
        return false;
      } finally {
        if (token === saveTokenRef.current) {
          savingRef.current = false;
        }
      }
    }, [projectWritable]);

    useEffect(() => {
      setEditorDirtyChecker(isDirtyStatus);
      registerEditorLeaveActions({
        isDirty: isDirtyStatus,
        save: async () => {
          if (!isDirtyStatus()) {
            return true;
          }
          return saveCurrent();
        },
        discard: discardAndClear,
      });
      return () => {
        setEditorDirtyChecker(null);
        registerEditorLeaveActions(null);
      };
    }, [discardAndClear, isDirtyStatus, saveCurrent]);

    useImperativeHandle(
      ref,
      () => ({
        attemptSelectChapter(next) {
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
          if (!isDirtyStatus()) {
            return true;
          }
          return saveCurrent();
        },
        discardAndClear,
      }),
      [discardAndClear, isDirtyStatus, saveCurrent],
    );

    useEffect(() => {
      if (!chapter) {
        loadTokenRef.current += 1;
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
          if (token === loadTokenRef.current) {
            setLoading(false);
          }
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
        // Drop dirty state; do not write. Incoming chapter load remounts the editor.
        setStatus("clean");
        setError(null);
        draftRef.current = baselineRef.current;
        setDraft(baselineRef.current);
        const next = pendingSwitch.next;
        setPendingSwitch(null);
        onSelectChapterRef.current(next);
        return;
      }
      const ok = await saveCurrent();
      if (!ok) {
        return;
      }
      const next = pendingSwitch.next;
      setPendingSwitch(null);
      onSelectChapterRef.current(next);
    }

    function handleMarkdownChange(markdown: string) {
      if (activeChapterIdRef.current === null) {
        return;
      }
      setDraft(markdown);
      draftRef.current = markdown;
      if (markdown === baselineRef.current) {
        setStatus((current) => (current === "saving" ? current : "clean"));
      } else {
        setStatus((current) => (current === "saving" ? current : "dirty"));
      }
    }

    const statusLabel = (() => {
      switch (status) {
        case "clean":
          return "Saved";
        case "dirty":
          return "Unsaved changes";
        case "saving":
          return "Saving…";
        case "error":
          return "Save failed";
        default:
          return "No chapter";
      }
    })();

    return (
      <section className="panel panel--editor" aria-label="Editor">
        <div className="panel-toolbar editor-header">
          <PageHeader
            title={chapter ? title || chapter.title : "Editor"}
            description={
              chapter
                ? "Markdown is stored in SQLite. Save manually when ready."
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
            <button
              type="button"
              disabled={
                !chapter ||
                !projectWritable ||
                loading ||
                status === "saving" ||
                status === "clean" ||
                status === "idle"
              }
              onClick={() => void saveCurrent()}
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
            disabled={!projectWritable}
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
                <button type="button" onClick={() => void handlePending("cancel")}>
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
