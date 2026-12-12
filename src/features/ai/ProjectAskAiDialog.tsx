import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { askAiAboutProject } from "../../services/aiService";
import type { AiSource } from "../../types/aiAsk";
import {
  canStartSourceNavigation,
  canSubmitAskAi,
  formatAskAiError,
  navigateAskAiSource,
  shouldApplyAskAiResult,
  sourceNavigationKey,
  sourceTypeLabel,
} from "./projectAskAi";
import "./ProjectAskAiDialog.css";

type ProjectAskAiDialogProps = {
  projectId: string;
  onClose: () => void;
  /** App binds Dialog `projectId` when calling `openWritingChapter`. */
  onOpenChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  /** App binds Dialog `projectId` when calling `openKnowledgeEntry`. */
  onOpenKnowledgeEntry: (
    projectId: string,
    entryId: string,
  ) => Promise<boolean>;
};

export function ProjectAskAiDialog({
  projectId,
  onClose,
  onOpenChapter,
  onOpenKnowledgeEntry,
}: ProjectAskAiDialogProps) {
  const titleId = useId();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<AiSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasAsked, setHasAsked] = useState(false);
  const [navigatingSourceId, setNavigatingSourceId] = useState<string | null>(
    null,
  );
  const [navigationError, setNavigationError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  useEffect(() => {
    setQuestion("");
    setAnswer("");
    setSources([]);
    setError(null);
    setLoading(false);
    setHasAsked(false);
    setNavigatingSourceId(null);
    setNavigationError(null);
    requestIdRef.current += 1;
  }, [projectId]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  function submitQuestion() {
    const trimmed = question.trim();
    if (
      !canSubmitAskAi(trimmed, loading) ||
      !canStartSourceNavigation({
        askLoading: false,
        navigatingSourceId,
      })
    ) {
      return;
    }

    const requestId = ++requestIdRef.current;
    const requestProjectId = projectIdRef.current;

    setLoading(true);
    setError(null);
    setNavigationError(null);
    setAnswer("");
    setSources([]);
    setHasAsked(true);

    void (async () => {
      try {
        const result = await askAiAboutProject({
          projectId: requestProjectId,
          question: trimmed,
        });
        if (
          !shouldApplyAskAiResult({
            requestId,
            currentRequestId: requestIdRef.current,
            requestProjectId,
            currentProjectId: projectIdRef.current,
          })
        ) {
          return;
        }
        setAnswer(result.answer);
        setSources(result.sources);
        setLoading(false);
      } catch (err) {
        if (
          !shouldApplyAskAiResult({
            requestId,
            currentRequestId: requestIdRef.current,
            requestProjectId,
            currentProjectId: projectIdRef.current,
          })
        ) {
          return;
        }
        setAnswer("");
        setSources([]);
        setError(formatAskAiError(err));
        setLoading(false);
      }
    })();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitQuestion();
  }

  function handleQuestionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submitQuestion();
    }
  }

  async function handleOpenSource(source: AiSource) {
    const key = sourceNavigationKey(source);
    if (
      !canStartSourceNavigation({
        askLoading: loading,
        navigatingSourceId,
      })
    ) {
      return;
    }

    setNavigationError(null);
    setNavigatingSourceId(key);

    try {
      const result = await navigateAskAiSource({
        source,
        projectId: projectIdRef.current,
        onOpenChapter,
        onOpenKnowledgeEntry,
      });

      if (result.ok) {
        onClose();
        return;
      }

      setNavigationError(
        result.error ?? "Could not open this source.",
      );
    } finally {
      setNavigatingSourceId(null);
    }
  }

  const submitEnabled =
    canSubmitAskAi(question, loading) &&
    canStartSourceNavigation({
      askLoading: false,
      navigatingSourceId,
    });
  const sourcesInteractive = canStartSourceNavigation({
    askLoading: loading,
    navigatingSourceId,
  });

  let resultBody: ReactNode;
  if (error) {
    resultBody = <p className="status status--error">{error}</p>;
  } else if (loading) {
    resultBody = <p className="status">Asking…</p>;
  } else if (!hasAsked) {
    resultBody = (
      <p className="status">
        Ask a question about this project&apos;s saved chapters and knowledge.
      </p>
    );
  } else if (!answer.trim()) {
    resultBody = <p className="status">No answer returned.</p>;
  } else {
    resultBody = (
      <div className="project-ask-ai-dialog__result">
        <p className="project-ask-ai-dialog__disclaimer">
          AI suggestions may be inaccurate. Please verify against the cited
          project materials.
        </p>
        <div className="project-ask-ai-dialog__answer" aria-label="AI answer">
          {answer}
        </div>
        <div className="project-ask-ai-dialog__sources">
          <h3 className="project-ask-ai-dialog__sources-title">Sources</h3>
          {sources.length === 0 ? (
            <p className="status">No sources were used for this answer.</p>
          ) : (
            <ul className="project-ask-ai-dialog__source-list">
              {sources.map((source) => {
                const key = sourceNavigationKey(source);
                const isNavigating = navigatingSourceId === key;
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className="project-ask-ai-dialog__source"
                      disabled={!sourcesInteractive && !isNavigating}
                      aria-busy={isNavigating}
                      onClick={() => void handleOpenSource(source)}
                    >
                      <span className="project-ask-ai-dialog__source-kind">
                        {sourceTypeLabel(source.source_type)}
                      </span>
                      <span className="project-ask-ai-dialog__source-title">
                        {source.title}
                      </span>
                      {isNavigating ? (
                        <span className="project-ask-ai-dialog__source-status">
                          Opening…
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {navigationError ? (
            <p className="status status--error">{navigationError}</p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog dialog--wide project-ask-ai-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          Ask AI
        </h2>
        <p className="project-ask-ai-dialog__subtitle">
          Read-only Q&amp;A for the current project
        </p>

        <form className="dialog__form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Question</span>
            <textarea
              autoFocus
              data-dialog-initial-focus
              rows={3}
              value={question}
              disabled={loading || navigatingSourceId !== null}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={handleQuestionKeyDown}
              placeholder="Ask about characters, plot, or notes in this project…"
              aria-label="Question for AI"
            />
          </label>

          <div className="dialog__actions">
            <button type="button" onClick={onClose}>
              Close
            </button>
            <button type="submit" disabled={!submitEnabled}>
              {loading ? "Asking…" : "Ask"}
            </button>
          </div>
        </form>

        <div className="project-ask-ai-dialog__body" aria-live="polite">
          {resultBody}
        </div>
      </div>
    </DialogBackdrop>
  );
}
