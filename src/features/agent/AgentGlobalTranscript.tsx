import { useT } from "../../i18n";
import type { AgentJournalEntry } from "../../types/agent";
import { formatAssistantDisplayText } from "./assistantDisplayText";

type AgentGlobalTranscriptProps = {
  entries: AgentJournalEntry[];
  /** Show an in-transcript “working” row while the Agent task is in flight. */
  working?: boolean;
};

/** Entries writers should see; tool/proposal lines stay out of the chat bubbles. */
function isUserFacingEntry(entry: AgentJournalEntry): boolean {
  return (
    entry.kind === "user_message" ||
    entry.kind === "final_answer" ||
    entry.kind === "task_failed"
  );
}

/** Hide staged-import machine hints appended for the model. */
function displayText(text: string): string {
  return text
    .replace(/\n\n\[[^\]]*(?:staged_import_id|暂存导入)[^\]]*\]\s*$/i, "")
    .trimEnd();
}

export function AgentGlobalTranscript({
  entries,
  working = false,
}: AgentGlobalTranscriptProps) {
  const t = useT();
  const visible = entries.filter(isUserFacingEntry);

  if (visible.length === 0 && !working) {
    return (
      <section
        className="agent-transcript"
        aria-label={t("agent.transcript.aria")}
      >
        <p className="agent-transcript__empty">{t("agent.transcript.empty")}</p>
      </section>
    );
  }

  return (
    <section
      className="agent-transcript"
      aria-label={t("agent.transcript.aria")}
    >
      <ul className="agent-transcript__list">
        {visible.map((entry, index) => {
          const key = `${entry.kind}-${index}`;
          if (entry.kind === "user_message") {
            return (
              <li key={key} className="agent-transcript__item" data-kind="user">
                <span className="agent-transcript__role">
                  {t("agent.transcript.you")}
                </span>
                <p className="agent-transcript__bubble agent-transcript__bubble--user">
                  {displayText(entry.text)}
                </p>
              </li>
            );
          }
          if (entry.kind === "final_answer") {
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind="assistant"
              >
                <span className="agent-transcript__role">
                  {t("agent.transcript.assistant")}
                </span>
                <p className="agent-transcript__bubble agent-transcript__bubble--assistant">
                  {formatAssistantDisplayText(entry.text)}
                </p>
              </li>
            );
          }
          if (entry.kind === "task_failed") {
            const cancelled = entry.code === "AGENT_CANCELLED";
            const message = cancelled
              ? t("agent.transcript.cancelled")
              : entry.code === "AGENT_BUDGET_EXCEEDED"
                ? t("agent.transcript.budgetExceeded")
                : entry.code === "AGENT_TOOLS_UNSUPPORTED"
                  ? t("agent.transcript.toolsUnsupported")
                  : t("agent.transcript.failed");
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind={cancelled ? "notice" : "error"}
              >
                <p
                  className={
                    cancelled
                      ? "agent-transcript__notice"
                      : "agent-transcript__notice agent-transcript__notice--error"
                  }
                  role={cancelled ? "status" : "alert"}
                >
                  {message}
                </p>
              </li>
            );
          }
          return null;
        })}
        {working ? (
          <li
            className="agent-transcript__item"
            data-kind="working"
            aria-live="polite"
          >
            <span className="agent-transcript__role">
              {t("agent.transcript.assistant")}
            </span>
            <p className="agent-transcript__bubble agent-transcript__bubble--assistant agent-transcript__bubble--working">
              {t("agent.workspace.submitting")}
            </p>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
