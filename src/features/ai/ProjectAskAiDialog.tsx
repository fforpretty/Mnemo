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
import { useT } from "../../i18n";
import { askAiAboutProject } from "../../services/aiService";
import type { AiSource } from "../../types/aiAsk";
import {
  canStartSourceNavigation,
  canSubmitAskAi,
  formatAskAiError,
  formatAskAiNavErrorKind,
  navigateAskAiSource,
  shouldApplyAskAiResult,
  sourceNavigationKey,
  sourceTypeLabel,
  type AskAiNavErrorKind,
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
  const t = useT();
  const titleId = useId();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<AiSource[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown | null>(null);
  const [hasAsked, setHasAsked] = useState(false);
  const [navigatingSourceId, setNavigatingSourceId] = useState<string | null>(
    null,
  );
  const [navigationErrorKind, setNavigationErrorKind] =
    useState<AskAiNavErrorKind | null>(null);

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
    setNavigationErrorKind(null);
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
    setNavigationErrorKind(null);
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
        setError(err);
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

    setNavigationErrorKind(null);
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

      setNavigationErrorKind(result.errorKind);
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
  if (error != null) {
    resultBody = (
      <p className="status status--error">{formatAskAiError(error)}</p>
    );
  } else if (loading) {
    resultBody = <p className="status">{t("askAi.asking")}</p>;
  } else if (!hasAsked) {
    resultBody = <p className="status">{t("askAi.hint")}</p>;
  } else if (!answer.trim()) {
    resultBody = <p className="status">{t("askAi.noAnswer")}</p>;
  } else {
    resultBody = (
      <div className="project-ask-ai-dialog__result">
        <p className="project-ask-ai-dialog__disclaimer">
          {t("askAi.disclaimer")}
        </p>
        <div
          className="project-ask-ai-dialog__answer"
          aria-label={t("askAi.aria.answer")}
        >
          {answer}
        </div>
        <div className="project-ask-ai-dialog__sources">
          <h3 className="project-ask-ai-dialog__sources-title">
            {t("askAi.sources.title")}
          </h3>
          {sources.length === 0 ? (
            <p className="status">{t("askAi.sources.empty")}</p>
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
                          {t("askAi.sources.opening")}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {navigationErrorKind ? (
            <p className="status status--error">
              {formatAskAiNavErrorKind(navigationErrorKind)}
            </p>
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
          {t("askAi.title")}
        </h2>
        <p className="project-ask-ai-dialog__subtitle">
          {t("askAi.subtitle")}
        </p>

        <form className="dialog__form" onSubmit={handleSubmit}>
          <label className="field">
            <span>{t("askAi.question")}</span>
            <textarea
              autoFocus
              data-dialog-initial-focus
              rows={3}
              value={question}
              disabled={loading || navigatingSourceId !== null}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={handleQuestionKeyDown}
              placeholder={t("askAi.placeholder")}
              aria-label={t("askAi.aria.question")}
            />
          </label>

          <div className="dialog__actions">
            <button type="button" onClick={onClose}>
              {t("common.close")}
            </button>
            <button type="submit" disabled={!submitEnabled}>
              {loading ? t("askAi.asking") : t("askAi.ask")}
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
