import { useT } from "../../i18n";
import type { AiSource } from "../../types/aiAsk";
import {
  formatAskAiNavErrorKind,
  sourceNavigationKey,
  sourceTypeLabel,
  type AskAiNavErrorKind,
} from "../ai/projectAskAi";

type AgentAskTranscriptProps = {
  loading: boolean;
  error: unknown | null;
  hasAsked: boolean;
  answer: string;
  sources: AiSource[];
  navigatingSourceId: string | null;
  navigationErrorKind: AskAiNavErrorKind | null;
  sourcesInteractive: boolean;
  formatError: (error: unknown) => string;
  onOpenSource: (source: AiSource) => void;
};

export function AgentAskTranscript({
  loading,
  error,
  hasAsked,
  answer,
  sources,
  navigatingSourceId,
  navigationErrorKind,
  sourcesInteractive,
  formatError,
  onOpenSource,
}: AgentAskTranscriptProps) {
  const t = useT();

  if (!hasAsked && error == null && !loading) {
    return null;
  }

  if (error != null) {
    return (
      <section
        className="agent-workspace__section"
        aria-label={t("askAi.title")}
      >
        <h3 className="agent-workspace__section-title">{t("askAi.title")}</h3>
        <p className="status status--error">{formatError(error)}</p>
      </section>
    );
  }

  if (loading) {
    return (
      <section
        className="agent-workspace__section"
        aria-label={t("askAi.title")}
      >
        <h3 className="agent-workspace__section-title">{t("askAi.title")}</h3>
        <p className="status">{t("askAi.asking")}</p>
      </section>
    );
  }

  if (!hasAsked) {
    return null;
  }

  return (
    <section className="agent-workspace__section" aria-label={t("askAi.title")}>
      <h3 className="agent-workspace__section-title">{t("askAi.title")}</h3>
      {!answer.trim() ? (
        <p className="status">{t("askAi.noAnswer")}</p>
      ) : (
        <>
          <p className="agent-workspace__disclaimer">{t("askAi.disclaimer")}</p>
          <div
            className="agent-workspace__answer"
            aria-label={t("askAi.aria.answer")}
          >
            {answer}
          </div>
          <div className="agent-workspace__sources">
            <h4 className="agent-workspace__sources-title">
              {t("askAi.sources.title")}
            </h4>
            {sources.length === 0 ? (
              <p className="status">{t("askAi.sources.empty")}</p>
            ) : (
              <ul className="agent-workspace__source-list">
                {sources.map((source) => {
                  const key = sourceNavigationKey(source);
                  const isNavigating = navigatingSourceId === key;
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className="agent-workspace__source"
                        disabled={!sourcesInteractive && !isNavigating}
                        aria-busy={isNavigating}
                        onClick={() => onOpenSource(source)}
                      >
                        <span className="agent-workspace__source-kind">
                          {sourceTypeLabel(source.source_type)}
                        </span>
                        <span className="agent-workspace__source-title">
                          {source.title}
                        </span>
                        {isNavigating ? (
                          <span className="agent-workspace__source-status">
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
        </>
      )}
    </section>
  );
}
