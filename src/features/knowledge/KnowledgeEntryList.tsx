import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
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
}: KnowledgeEntryListProps) {
  return (
    <section className="panel" aria-label="Knowledge entries">
      <div className="panel-toolbar">
        <PageHeader title="Entries" description={filterLabel} />
        <button
          type="button"
          className="button--secondary"
          disabled={!projectWritable}
          onClick={onCreate}
        >
          New entry
        </button>
      </div>

      {loading ? <p className="status">Loading entries…</p> : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!loading && entries.length === 0 ? (
        <EmptyState
          title="No entries"
          description="Create a knowledge entry for this project."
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
    </section>
  );
}
