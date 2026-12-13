import { useState } from "react";
import { useT } from "../../i18n";
import type { AgentProposalView } from "../../types/agent";

type DiffRow = { kind: string; text: string };
type Preview = {
  action?: string;
  title?: string;
  name?: string;
  before?: string;
  after?: string;
  note?: string | null;
  diff?: {
    rows?: DiffRow[];
    stats?: { added: number; removed: number; unchanged: number };
    truncated?: boolean;
  };
};

function readPreview(preview: unknown): Preview {
  if (preview && typeof preview === "object") {
    return preview as Preview;
  }
  return {};
}

type AgentProposalCardProps = {
  proposal: AgentProposalView;
  busy: boolean;
  error: string | null;
  onConfirm: (strong: boolean) => void;
  onReject: () => void;
};

export function AgentProposalCard({
  proposal,
  busy,
  error,
  onConfirm,
  onReject,
}: AgentProposalCardProps) {
  const t = useT();
  const [strongChecked, setStrongChecked] = useState(false);
  const preview = readPreview(proposal.preview);
  const isChapterEdit = proposal.tool_id === "edit_chapter_content";
  const stats = preview.diff?.stats;
  const rows = preview.diff?.rows ?? [];

  const riskLabel = proposal.requires_strong_confirm
    ? t("agent.proposal.riskDanger")
    : t("agent.proposal.riskWrite");

  const confirmDisabled = busy || (proposal.requires_strong_confirm && !strongChecked);

  return (
    <section
      className="agent-proposal"
      aria-label={t("agent.proposal.aria")}
      data-risk={proposal.risk_tier}
    >
      <div className="agent-proposal__header">
        <span className="agent-proposal__risk">{riskLabel}</span>
        <span className="agent-proposal__tool">{proposal.tool_id}</span>
      </div>
      <p className="agent-proposal__summary">{proposal.human_summary}</p>

      {isChapterEdit ? (
        <div className="agent-proposal__diff">
          {stats ? (
            <p className="status">
              {t("agent.proposal.diffStats", {
                added: String(stats.added),
                removed: String(stats.removed),
              })}
            </p>
          ) : null}
          {rows.length > 0 ? (
            <pre className="agent-proposal__diff-body">
              {rows.map((row, index) => (
                <div key={index} data-kind={row.kind}>
                  {row.kind === "add" ? "+ " : row.kind === "remove" ? "- " : "  "}
                  {row.text}
                </div>
              ))}
            </pre>
          ) : (
            <div className="agent-proposal__before-after">
              <pre aria-label={t("agent.proposal.before")}>{preview.before}</pre>
              <pre aria-label={t("agent.proposal.after")}>{preview.after}</pre>
            </div>
          )}
          {preview.note ? (
            <p className="status">{preview.note}</p>
          ) : null}
        </div>
      ) : null}

      {proposal.requires_strong_confirm ? (
        <label className="agent-proposal__strong">
          <input
            type="checkbox"
            checked={strongChecked}
            onChange={(event) => setStrongChecked(event.target.checked)}
            disabled={busy}
          />
          {t("agent.proposal.strongConfirm")}
        </label>
      ) : null}

      {error ? <p className="status status--error">{error}</p> : null}

      <div className="agent-proposal__actions">
        <button
          type="button"
          className="button--primary"
          onClick={() => onConfirm(strongChecked)}
          disabled={confirmDisabled}
        >
          {busy ? t("agent.proposal.working") : t("agent.proposal.confirm")}
        </button>
        <button type="button" onClick={onReject} disabled={busy}>
          {t("agent.proposal.reject")}
        </button>
      </div>
    </section>
  );
}
