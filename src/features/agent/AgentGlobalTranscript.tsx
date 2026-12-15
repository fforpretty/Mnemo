import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import type { AgentJournalEntry } from "../../types/agent";
import { classifyAgentTaskFailure } from "./agentTaskFailure";
import { displayUserJournalText } from "./agentTranscriptDisplay";
import { formatAssistantDisplayText } from "./assistantDisplayText";

type AgentGlobalTranscriptProps = {
  entries: AgentJournalEntry[];
  /** Show an in-transcript “working” row while the Agent task is in flight. */
  working?: boolean;
  /** When false, hide edit/restore affordances (e.g. no active session). */
  actionsEnabled?: boolean;
  onRestoreToHere?: (journalIndex: number) => void;
  onEditResubmit?: (journalIndex: number, text: string) => void;
};

/** Entries writers should see; tool/proposal lines stay out of the chat bubbles. */
function isUserFacingEntry(entry: AgentJournalEntry): boolean {
  return (
    entry.kind === "user_message" ||
    entry.kind === "final_answer" ||
    entry.kind === "task_failed"
  );
}

export function AgentGlobalTranscript({
  entries,
  working = false,
  actionsEnabled = false,
  onRestoreToHere,
  onEditResubmit,
}: AgentGlobalTranscriptProps) {
  const t = useT();
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const visible = entries
    .map((entry, journalIndex) => ({ entry, journalIndex }))
    .filter(({ entry }) => isUserFacingEntry(entry));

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
        {visible.map(({ entry, journalIndex }) => {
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
                          title={t("agent.transcript.restore")}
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
      </ul>
    </section>
  );
}
