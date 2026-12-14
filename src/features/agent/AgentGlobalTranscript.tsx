import { useT } from "../../i18n";
import type { AgentJournalEntry } from "../../types/agent";

type AgentGlobalTranscriptProps = {
  entries: AgentJournalEntry[];
};

/** Entries writers should see; tool/proposal journal lines stay in memory only. */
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

export function AgentGlobalTranscript({ entries }: AgentGlobalTranscriptProps) {
  const t = useT();
  const visible = entries.filter(isUserFacingEntry);

  if (visible.length === 0) {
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
                  {entry.text}
                </p>
              </li>
            );
          }
          if (entry.kind === "task_failed") {
            return (
              <li key={key} className="agent-transcript__item" data-kind="error">
                <p className="status status--error">
                  {entry.message || entry.code}
                </p>
              </li>
            );
          }
          return null;
        })}
      </ul>
    </section>
  );
}
