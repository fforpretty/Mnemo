import { useState } from "react";
import { useT } from "../../i18n";
import type { AgentAppliedChange } from "../../types/agent";

type AgentReviewStripProps = {
  changes: AgentAppliedChange[];
  busy: boolean;
  error: string | null;
  onUndoAll: () => void;
  onUndoOne: (changeId: string) => void;
  onDismiss: () => void;
};

export function AgentReviewStrip({
  changes,
  busy,
  error,
  onUndoAll,
  onUndoOne,
  onDismiss,
}: AgentReviewStripProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  if (changes.length === 0) {
    return null;
  }

  const visible = expanded ? changes : changes.slice(0, 3);
  const remaining = changes.length - visible.length;

  return (
    <section
      className="agent-review"
      aria-label={t("agent.review.aria")}
    >
      <div className="agent-review__row">
        <p className="agent-review__summary">
          {t("agent.review.appliedCount", { count: String(changes.length) })}
        </p>
        <div className="agent-review__actions">
          <button
            type="button"
            className="button--primary"
            onClick={onUndoAll}
            disabled={busy}
          >
            {busy ? t("agent.review.working") : t("agent.review.undoAll")}
          </button>
          <button type="button" onClick={onDismiss} disabled={busy}>
            {t("agent.review.dismiss")}
          </button>
        </div>
      </div>

      <ul className="agent-review__list">
        {visible.map((change) => (
          <li key={change.id} className="agent-review__item">
            <span className="agent-review__item-text">{change.summary}</span>
            <button
              type="button"
              className="agent-review__undo-one"
              onClick={() => onUndoOne(change.id)}
              disabled={busy}
            >
              {t("agent.review.undoOne")}
            </button>
          </li>
        ))}
      </ul>

      {remaining > 0 || expanded ? (
        <button
          type="button"
          className="agent-review__toggle"
          onClick={() => setExpanded((v) => !v)}
          disabled={busy}
        >
          {expanded
            ? t("agent.review.showLess")
            : t("agent.review.showMore", { count: String(remaining) })}
        </button>
      ) : null}

      {error ? <p className="status status--error">{error}</p> : null}
    </section>
  );
}
