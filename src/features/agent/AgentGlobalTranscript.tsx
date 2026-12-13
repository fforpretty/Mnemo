import { useT } from "../../i18n";
import type { AgentJournalEntry } from "../../types/agent";

type AgentGlobalTranscriptProps = {
  entries: AgentJournalEntry[];
  projectNames?: Record<string, string>;
};

function scopeLabel(
  boundProjectId: string | null | undefined,
  projectNames: Record<string, string> | undefined,
  globalLabel: string,
  projectLabel: (name: string) => string,
): string {
  if (!boundProjectId) {
    return globalLabel;
  }
  const name = projectNames?.[boundProjectId];
  return projectLabel(name ?? boundProjectId.slice(0, 8));
}

export function AgentGlobalTranscript({
  entries,
  projectNames,
}: AgentGlobalTranscriptProps) {
  const t = useT();

  if (entries.length === 0) {
    return (
      <section
        className="agent-transcript"
        aria-label={t("agent.transcript.aria")}
      >
        <h3 className="agent-workspace__section-title">
          {t("agent.transcript.title")}
        </h3>
        <p className="status">{t("agent.transcript.empty")}</p>
      </section>
    );
  }

  return (
    <section
      className="agent-transcript"
      aria-label={t("agent.transcript.aria")}
    >
      <h3 className="agent-workspace__section-title">
        {t("agent.transcript.title")}
      </h3>
      <ul className="agent-transcript__list">
        {entries.map((entry, index) => {
          const key = `${entry.kind}-${index}`;
          if (entry.kind === "user_message") {
            return (
              <li key={key} className="agent-transcript__item" data-kind="user">
                <div className="agent-transcript__meta">
                  <span className="agent-transcript__role">
                    {t("agent.transcript.you")}
                  </span>
                  <span className="agent-transcript__scope">
                    {scopeLabel(
                      entry.bound_project_id,
                      projectNames,
                      t("agent.transcript.scopeGlobal"),
                      (name) =>
                        t("agent.transcript.scopeProject", { name }),
                    )}
                  </span>
                </div>
                <p className="agent-transcript__bubble agent-transcript__bubble--user">
                  {entry.text}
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
                <div className="agent-transcript__meta">
                  <span className="agent-transcript__role">
                    {t("agent.transcript.assistant")}
                  </span>
                  <span className="agent-transcript__scope">
                    {scopeLabel(
                      entry.bound_project_id,
                      projectNames,
                      t("agent.transcript.scopeGlobal"),
                      (name) =>
                        t("agent.transcript.scopeProject", { name }),
                    )}
                  </span>
                </div>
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
          if (entry.kind === "tool_result" || entry.kind === "tool_error") {
            return (
              <li key={key} className="agent-transcript__item" data-kind="tool">
                <p className="agent-transcript__tool">
                  {entry.kind === "tool_result"
                    ? t("agent.transcript.toolOk", { tool: entry.tool_id })
                    : t("agent.transcript.toolErr", {
                        tool: entry.tool_id,
                        code: entry.code,
                      })}
                </p>
              </li>
            );
          }
          if (entry.kind === "proposal_created") {
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind="proposal"
              >
                <p className="agent-transcript__tool">
                  {t("agent.transcript.proposal", {
                    summary: entry.human_summary,
                  })}
                </p>
              </li>
            );
          }
          if (entry.kind === "proposal_resolved") {
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind="proposal"
              >
                <p className="agent-transcript__tool">
                  {t("agent.transcript.proposalResolved", {
                    status: entry.status,
                  })}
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
