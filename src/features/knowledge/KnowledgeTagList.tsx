import { PageHeader } from "../../components/PageHeader";
import type { Tag } from "../../types/tag";

export type TagFilterId = "all" | string;

type KnowledgeTagListProps = {
  tags: Tag[];
  selectedTagId: TagFilterId;
  projectWritable: boolean;
  loading: boolean;
  error: string | null;
  onSelect: (id: TagFilterId) => void;
  onCreate: () => void;
  onRename: (tag: Tag) => void;
  onDelete: (tag: Tag) => void;
  onRetry: () => void;
};

export function KnowledgeTagList({
  tags,
  selectedTagId,
  projectWritable,
  loading,
  error,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onRetry,
}: KnowledgeTagListProps) {
  return (
    <section className="panel knowledge-tag-panel" aria-label="Knowledge tags">
      <div className="panel-toolbar">
        <PageHeader title="Tags" />
        <button
          type="button"
          className="button--secondary"
          disabled={!projectWritable}
          onClick={onCreate}
        >
          New tag
        </button>
      </div>

      {loading ? <p className="status">Loading tags…</p> : null}
      {error ? (
        <div className="knowledge-tag-panel__error">
          <p className="status status--error">{error}</p>
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}

      {!loading && !error ? (
        <>
          <ul className="knowledge-type-list">
            <li>
              <button
                type="button"
                className={
                  selectedTagId === "all"
                    ? "knowledge-type-list__item is-selected"
                    : "knowledge-type-list__item"
                }
                onClick={() => onSelect("all")}
              >
                All tags
              </button>
            </li>
          </ul>

          {tags.length === 0 ? (
            <p className="tree-empty">No tags yet.</p>
          ) : (
            <ul className="knowledge-type-list">
              {tags.map((tag) => (
                <li key={tag.id} className="knowledge-type-list__row">
                  <button
                    type="button"
                    className={
                      selectedTagId === tag.id
                        ? "knowledge-type-list__item is-selected"
                        : "knowledge-type-list__item"
                    }
                    onClick={() => onSelect(tag.id)}
                  >
                    {tag.name}
                  </button>
                  {projectWritable ? (
                    <div className="knowledge-type-list__actions">
                      <button
                        type="button"
                        title="Rename"
                        onClick={() => onRename(tag)}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => onDelete(tag)}
                      >
                        ×
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
