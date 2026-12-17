import { useState } from "react";
import {
  ContextMenu,
  type ContextMenuItem,
} from "../../components/ContextMenu";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { useContextMenu } from "../../components/useContextMenu";
import { useT } from "../../i18n";
import type { KnowledgeEntrySummary } from "../../types/knowledgeEntry";

type KnowledgeEntryListProps = {
  entries: KnowledgeEntrySummary[];
  selectedEntryId: string | null;
  projectWritable: boolean;
  loading: boolean;
  error: string | null;
  filterLabel: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  /** Opens the existing delete confirm flow (DANGER). */
  onDeleteEntry?: (entry: KnowledgeEntrySummary) => void;
};

export function KnowledgeEntryList({
  entries,
  selectedEntryId,
  projectWritable,
  loading,
  error,
  filterLabel,
  onSelect,
  onCreate,
  onDeleteEntry,
}: KnowledgeEntryListProps) {
  const t = useT();
  const { open, x, y, openAt, close } = useContextMenu();
  const [menuItems, setMenuItems] = useState<ContextMenuItem[]>([]);

  return (
    <section
      className="panel"
      aria-label={t("knowledge.workspace.aria.entries")}
    >
      <div className="rail-toolbar">
        <div className="rail-toolbar__lead">
          <h3 className="rail-title">{t("knowledge.entries.title")}</h3>
          <span className="rail-meta">{filterLabel}</span>
        </div>
        <button
          type="button"
          className="button--quiet button--sm"
          disabled={!projectWritable}
          onClick={onCreate}
        >
          <Icon name="plus" size={14} />
          {t("knowledge.entries.new")}
        </button>
      </div>

      {loading ? (
        <p className="status">{t("knowledge.entries.loading")}</p>
      ) : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!loading && entries.length === 0 ? (
        <EmptyState
          title={t("knowledge.entries.empty.title")}
          description={t("knowledge.entries.empty.description")}
        />
      ) : null}

      {entries.length > 0 ? (
        <ul className="knowledge-entry-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={
                  selectedEntryId === entry.id
                    ? "knowledge-entry-list__item is-selected"
                    : "knowledge-entry-list__item"
                }
                onClick={() => onSelect(entry.id)}
                onContextMenu={(event) => {
                  if (!projectWritable || !onDeleteEntry) {
                    return;
                  }
                  setMenuItems([
                    {
                      id: "delete",
                      label: t("common.delete"),
                      danger: true,
                      onSelect: () => onDeleteEntry(entry),
                    },
                  ]);
                  openAt(event);
                }}
              >
                <span className="knowledge-entry-list__name">{entry.name}</span>
                {entry.summary ? (
                  <span className="knowledge-entry-list__summary">
                    {entry.summary}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <ContextMenu
        open={open}
        x={x}
        y={y}
        items={menuItems}
        onClose={close}
        ariaLabel={t("knowledge.entries.title")}
      />
    </section>
  );
}
