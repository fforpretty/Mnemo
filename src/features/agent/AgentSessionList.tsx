import { useState } from "react";
import {
  ContextMenu,
  type ContextMenuItem,
} from "../../components/ContextMenu";
import { Icon } from "../../components/Icon";
import { useContextMenu } from "../../components/useContextMenu";
import { useT } from "../../i18n";
import type { AgentSessionSummary } from "../../types/agent";

type AgentSessionListProps = {
  sessions: AgentSessionSummary[];
  activeSessionId: string | null;
  busy?: boolean;
  onSelect: (sessionId: string) => void;
  onCreate: () => void;
  onDelete: (sessionId: string) => void;
};

export function AgentSessionList({
  sessions,
  activeSessionId,
  busy = false,
  onSelect,
  onCreate,
  onDelete,
}: AgentSessionListProps) {
  const t = useT();
  const { open, x, y, openAt, close } = useContextMenu();
  const [menuItems, setMenuItems] = useState<ContextMenuItem[]>([]);
  const canDelete = sessions.length > 1;

  return (
    <div className="agent-session-list" aria-label={t("agent.sessions.title")}>
      <button
        type="button"
        className="agent-session-list__new"
        disabled={busy}
        title={t("agent.sessions.new")}
        aria-label={t("agent.sessions.new")}
        onClick={onCreate}
      >
        <Icon name="plus" size={14} />
      </button>
      <ul className="agent-session-list__items">
        {sessions.map((session) => {
          const active = session.id === activeSessionId;
          return (
            <li key={session.id} className="agent-session-list__item">
              <button
                type="button"
                className={
                  active
                    ? "agent-session-list__chip agent-session-list__chip--active"
                    : "agent-session-list__chip"
                }
                disabled={busy}
                onClick={() => onSelect(session.id)}
                onContextMenu={(event) => {
                  if (busy || !canDelete) {
                    event.preventDefault();
                    return;
                  }
                  setMenuItems([
                    {
                      id: "delete",
                      label: t("agent.sessions.delete"),
                      danger: true,
                      onSelect: () => onDelete(session.id),
                    },
                  ]);
                  openAt(event);
                }}
              >
                <span className="agent-session-list__name">{session.title}</span>
              </button>
              {active && canDelete ? (
                <button
                  type="button"
                  className="agent-session-list__delete"
                  disabled={busy}
                  title={t("agent.sessions.delete")}
                  aria-label={t("agent.sessions.delete")}
                  onClick={() => onDelete(session.id)}
                >
                  <Icon name="close" size={12} />
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ContextMenu
        open={open}
        x={x}
        y={y}
        items={menuItems}
        onClose={close}
        ariaLabel={t("agent.sessions.title")}
      />
    </div>
  );
}
