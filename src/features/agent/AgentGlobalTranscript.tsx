import {
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Icon } from "../../components/Icon";
import { useT, type MessageKey } from "../../i18n";
import type {
  AgentAppliedChange,
  AgentJournalEntry,
  AgentProposalView,
} from "../../types/agent";
import { classifyAgentTaskFailure } from "./agentTaskFailure";
import {
  buildTranscriptVisibleRows,
  displayUserJournalText,
  proposalOutcomeTone,
} from "./agentTranscriptDisplay";
import { formatAssistantDisplayText } from "./assistantDisplayText";

type AgentGlobalTranscriptProps = {
  entries: AgentJournalEntry[];
  /** Show an in-transcript “working” row while the Agent task is in flight. */
  working?: boolean;
  /** When false, hide edit/restore affordances (e.g. no active session). */
  actionsEnabled?: boolean;
  onRestoreToHere?: (journalIndex: number) => void;
  onEditResubmit?: (journalIndex: number, text: string) => void;
  /** DANGER pause — confirm/reject on the pending operation bubble. */
  pendingProposal?: AgentProposalView | null;
  proposalBusy?: boolean;
  proposalError?: string | null;
  onConfirmProposal?: (strong: boolean, approveRemaining: boolean) => void;
  onRejectProposal?: () => void;
  /**
   * WRITE keep/undo after the task finished a full reply (not while working
   * or waiting on DANGER confirm).
   */
  reviewChanges?: AgentAppliedChange[];
  reviewBusy?: boolean;
  reviewError?: string | null;
  showReview?: boolean;
  onUndoAllReview?: () => void;
  onUndoOneReview?: (changeId: string) => void;
  onKeepReview?: () => void;
};

const PROPOSAL_STATUS_KEYS: Record<string, MessageKey> = {
  pending: "agent.transcript.proposalStatus.pending",
  accepted: "agent.transcript.proposalStatus.accepted",
  rejected: "agent.transcript.proposalStatus.rejected",
  expired: "agent.transcript.proposalStatus.expired",
  executed: "agent.transcript.proposalStatus.executed",
  failed: "agent.transcript.proposalStatus.failed",
  conflict: "agent.transcript.proposalStatus.conflict",
};

export function AgentGlobalTranscript({
  entries,
  working = false,
  actionsEnabled = false,
  onRestoreToHere,
  onEditResubmit,
  pendingProposal = null,
  proposalBusy = false,
  proposalError = null,
  onConfirmProposal,
  onRejectProposal,
  reviewChanges = [],
  reviewBusy = false,
  reviewError = null,
  showReview = false,
  onUndoAllReview,
  onUndoOneReview,
  onKeepReview,
}: AgentGlobalTranscriptProps) {
  const t = useT();
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [strongChecked, setStrongChecked] = useState(false);
  const [approveRemaining, setApproveRemaining] = useState(false);
  const visible = buildTranscriptVisibleRows(entries);
  const foldOkOpsIntoReview = showReview && reviewChanges.length > 0;

  useEffect(() => {
    setStrongChecked(false);
    setApproveRemaining(false);
  }, [pendingProposal?.proposal_id]);

  function startEdit(journalIndex: number, text: string) {
    setEditingIndex(journalIndex);
    setEditDraft(displayUserJournalText(text));
  }

  function cancelEdit() {
    setEditingIndex(null);
    setEditDraft("");
  }

  function submitEdit(event?: FormEvent) {
    event?.preventDefault();
    if (editingIndex == null || !onEditResubmit) {
      return;
    }
    const trimmed = editDraft.trim();
    if (!trimmed) {
      return;
    }
    const index = editingIndex;
    cancelEdit();
    onEditResubmit(index, trimmed);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
      return;
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submitEdit();
    }
  }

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
        {visible.map((row) => {
          if (row.kind === "proposal") {
            const isPendingCard =
              pendingProposal != null &&
              pendingProposal.proposal_id === row.proposalId &&
              row.resolved == null;
            const tone = isPendingCard
              ? "pending"
              : proposalOutcomeTone(row.resolved);
            const statusKey = row.resolved
              ? (PROPOSAL_STATUS_KEYS[row.resolved.status] ??
                "agent.transcript.proposalStatus.failed")
              : "agent.transcript.proposalStatus.pending";
            const label =
              tone === "pending"
                ? t("agent.transcript.opPending", { summary: row.summary })
                : t("agent.transcript.opResolved", {
                    summary: row.summary,
                    status: t(statusKey),
                  });
            const confirmDisabled =
              proposalBusy ||
              (pendingProposal?.requires_strong_confirm === true &&
                !strongChecked);

            return (
              <li
                key={`proposal-${row.proposalId}-${row.journalIndex}`}
                className="agent-transcript__item"
                data-kind="op"
                data-tone={tone}
              >
                <span className="agent-transcript__role">
                  {t("agent.transcript.operation")}
                </span>
                <div
                  className={
                    tone === "error"
                      ? "agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-error"
                      : tone === "ok"
                        ? "agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-ok"
                        : tone === "neutral"
                          ? "agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-neutral"
                          : "agent-transcript__bubble agent-transcript__bubble--op"
                  }
                  role="status"
                >
                  <p className="agent-transcript__op-text">{label}</p>
                  {isPendingCard && pendingProposal ? (
                    <div className="agent-transcript__op-controls">
                      {pendingProposal.requires_strong_confirm ? (
                        <div className="agent-transcript__op-checks">
                          <label className="agent-transcript__op-check">
                            <input
                              type="checkbox"
                              checked={strongChecked}
                              disabled={proposalBusy}
                              onChange={(event) =>
                                setStrongChecked(event.target.checked)
                              }
                            />
                            {t("agent.proposal.strongConfirm")}
                          </label>
                          <label className="agent-transcript__op-check">
                            <input
                              type="checkbox"
                              checked={approveRemaining}
                              disabled={proposalBusy}
                              onChange={(event) =>
                                setApproveRemaining(event.target.checked)
                              }
                            />
                            {t("agent.proposal.approveRemaining")}
                          </label>
                        </div>
                      ) : null}
                      <div className="agent-transcript__op-actions">
                        <button
                          type="button"
                          className="button--primary button--sm"
                          disabled={confirmDisabled || !onConfirmProposal}
                          onClick={() =>
                            onConfirmProposal?.(strongChecked, approveRemaining)
                          }
                        >
                          {proposalBusy
                            ? t("agent.proposal.working")
                            : t("agent.proposal.confirm")}
                        </button>
                        <button
                          type="button"
                          className="button--sm"
                          disabled={proposalBusy || !onRejectProposal}
                          onClick={() => onRejectProposal?.()}
                        >
                          {t("agent.proposal.reject")}
                        </button>
                      </div>
                      {proposalError ? (
                        <p className="status status--error">{proposalError}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          }

          const { entry, journalIndex } = row;
          const key = `${entry.kind}-${journalIndex}`;

          if (entry.kind === "user_message") {
            const showActions =
              actionsEnabled &&
              editingIndex !== journalIndex &&
              (onRestoreToHere != null || onEditResubmit != null);
            if (editingIndex === journalIndex) {
              return (
                <li
                  key={key}
                  className="agent-transcript__item"
                  data-kind="user"
                >
                  <span className="agent-transcript__role">
                    {t("agent.transcript.you")}
                  </span>
                  <form
                    className="agent-transcript__edit"
                    onSubmit={submitEdit}
                  >
                    <textarea
                      className="agent-transcript__edit-input"
                      rows={3}
                      value={editDraft}
                      onChange={(event) => setEditDraft(event.target.value)}
                      onKeyDown={handleEditKeyDown}
                      aria-label={t("agent.transcript.editAria")}
                      autoFocus
                    />
                    <div className="agent-transcript__edit-actions">
                      <button
                        type="button"
                        className="button--ghost button--sm"
                        onClick={cancelEdit}
                      >
                        {t("agent.transcript.editCancel")}
                      </button>
                      <button
                        type="submit"
                        className="button--primary button--sm"
                        disabled={!editDraft.trim()}
                      >
                        {t("agent.transcript.editSubmit")}
                      </button>
                    </div>
                  </form>
                </li>
              );
            }
            return (
              <li key={key} className="agent-transcript__item" data-kind="user">
                <div className="agent-transcript__user-head">
                  {showActions ? (
                    <div className="agent-transcript__bubble-actions">
                      {onEditResubmit ? (
                        <button
                          type="button"
                          className="agent-transcript__action-btn"
                          title={t("agent.transcript.edit")}
                          aria-label={t("agent.transcript.edit")}
                          onClick={() => startEdit(journalIndex, entry.text)}
                        >
                          <Icon name="pencil" size={14} />
                        </button>
                      ) : null}
                      {onRestoreToHere ? (
                        <button
                          type="button"
                          className="agent-transcript__action-btn"
                          title={t("agent.transcript.restoreTitle")}
                          aria-label={t("agent.transcript.restore")}
                          onClick={() => onRestoreToHere(journalIndex)}
                        >
                          <Icon name="arrowLeft" size={14} />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <span className="agent-transcript__role">
                    {t("agent.transcript.you")}
                  </span>
                </div>
                <p className="agent-transcript__bubble agent-transcript__bubble--user">
                  {displayUserJournalText(entry.text)}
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
            const classified = classifyAgentTaskFailure(
              entry.code,
              entry.message,
            );
            const message =
              classified.kind === "protocolToolCalls"
                ? t("agent.transcript.protocolToolCalls")
                : t(classified.key);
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

          if (entry.kind === "tool_result") {
            // Successful WRITEs fold into the single Keep/Undo review bubble.
            if (foldOkOpsIntoReview && entry.ok) {
              return null;
            }
            const summary =
              entry.summary?.trim() ||
              t("agent.transcript.toolFallback", { tool: entry.tool_id });
            const label = entry.ok
              ? t("agent.transcript.opDone", { summary })
              : t("agent.transcript.opFailed", { summary });
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind="op"
                data-tone={entry.ok ? "ok" : "error"}
              >
                <span className="agent-transcript__role">
                  {t("agent.transcript.operation")}
                </span>
                <div
                  className={
                    entry.ok
                      ? "agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-ok"
                      : "agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-error"
                  }
                  role="status"
                >
                  <p className="agent-transcript__op-text">{label}</p>
                </div>
              </li>
            );
          }

          if (entry.kind === "tool_error") {
            return (
              <li
                key={key}
                className="agent-transcript__item"
                data-kind="op"
                data-tone="error"
              >
                <span className="agent-transcript__role">
                  {t("agent.transcript.operation")}
                </span>
                <p
                  className="agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-error"
                  role="alert"
                >
                  {t("agent.transcript.toolErr", {
                    tool: entry.tool_id,
                    code: entry.code,
                  })}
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
            aria-busy="true"
          >
            <span className="agent-transcript__role">
              {t("agent.transcript.assistant")}
            </span>
            <p
              className="agent-transcript__bubble agent-transcript__bubble--assistant agent-transcript__bubble--working"
              role="status"
            >
              <span className="agent-working">
                <span className="agent-working__label">
                  {t("agent.workspace.submitting")}
                </span>
                <span className="agent-working__dots" aria-hidden="true">
                  <span className="agent-working__dot" />
                  <span className="agent-working__dot" />
                  <span className="agent-working__dot" />
                </span>
              </span>
            </p>
          </li>
        ) : null}
        {showReview && reviewChanges.length > 0 ? (
          <li
            className="agent-transcript__item"
            data-kind="op"
            data-tone="ok"
          >
            <span className="agent-transcript__role">
              {t("agent.transcript.operation")}
            </span>
            <div
              className="agent-transcript__bubble agent-transcript__bubble--op agent-transcript__bubble--op-ok agent-transcript__bubble--review"
              role="status"
              aria-label={t("agent.review.aria")}
            >
              <p className="agent-transcript__op-text">
                {t("agent.review.appliedCount", {
                  count: String(reviewChanges.length),
                })}
              </p>
              {reviewChanges.map((change) => (
                <div key={change.id} className="agent-transcript__review-row">
                  <span>{change.summary}</span>
                  <button
                    type="button"
                    className="button--sm"
                    disabled={reviewBusy || !onUndoOneReview}
                    onClick={() => onUndoOneReview?.(change.id)}
                  >
                    {t("agent.review.undoOne")}
                  </button>
                </div>
              ))}
              <div className="agent-transcript__op-actions">
                <button
                  type="button"
                  className="button--primary button--sm"
                  disabled={reviewBusy || !onKeepReview}
                  onClick={() => onKeepReview?.()}
                >
                  {t("agent.review.dismiss")}
                </button>
                <button
                  type="button"
                  className="button--sm"
                  disabled={reviewBusy || !onUndoAllReview}
                  onClick={() => onUndoAllReview?.()}
                >
                  {reviewBusy
                    ? t("agent.review.working")
                    : t("agent.review.undoAll")}
                </button>
              </div>
              {reviewError ? (
                <p className="status status--error">{reviewError}</p>
              ) : null}
            </div>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
