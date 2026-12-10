import { PageHeader } from "../../components/PageHeader";
import type { KnowledgeType } from "../../types/knowledgeType";

export type TypeFilterId = "all" | string;

type KnowledgeTypeListProps = {
  types: KnowledgeType[];
  selectedTypeId: TypeFilterId;
  projectWritable: boolean;
  loading: boolean;
  error: string | null;
  onSelect: (id: TypeFilterId) => void;
  onCreate: () => void;
  onEdit: (type: KnowledgeType) => void;
  onDelete: (type: KnowledgeType) => void;
};

export function KnowledgeTypeList({
  types,
  selectedTypeId,
  projectWritable,
  loading,
  error,
  onSelect,
  onCreate,
  onEdit,
  onDelete,
}: KnowledgeTypeListProps) {
  const builtins = types.filter((item) => item.is_builtin);
  const customs = types.filter((item) => !item.is_builtin);

  return (
    <aside className="panel panel--rail" aria-label="Knowledge types">
      <div className="panel-toolbar">
        <PageHeader title="Types" description="Built-in and custom types." />
        <button type="button" disabled={!projectWritable} onClick={onCreate}>
          New type
        </button>
      </div>

      {loading ? <p className="status">Loading types…</p> : null}
      {error ? <p className="status status--error">{error}</p> : null}

      <ul className="knowledge-type-list">
        <li>
          <button
            type="button"
            className={
              selectedTypeId === "all"
                ? "knowledge-type-list__item is-selected"
                : "knowledge-type-list__item"
            }
            onClick={() => onSelect("all")}
          >
            All types
          </button>
        </li>
      </ul>

      {builtins.length > 0 ? (
        <div className="knowledge-type-group">
          <h3 className="knowledge-type-group__title">Built-in</h3>
          <ul className="knowledge-type-list">
            {builtins.map((type) => (
              <li key={type.id}>
                <button
                  type="button"
                  className={
                    selectedTypeId === type.id
                      ? "knowledge-type-list__item is-selected"
                      : "knowledge-type-list__item"
                  }
                  onClick={() => onSelect(type.id)}
                >
                  <span>{type.name}</span>
                  <span className="knowledge-type-list__badge">built-in</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="knowledge-type-group">
        <h3 className="knowledge-type-group__title">Custom</h3>
        {customs.length === 0 ? (
          <p className="tree-empty">No custom types yet.</p>
        ) : (
          <ul className="knowledge-type-list">
            {customs.map((type) => (
              <li key={type.id} className="knowledge-type-list__row">
                <button
                  type="button"
                  className={
                    selectedTypeId === type.id
                      ? "knowledge-type-list__item is-selected"
                      : "knowledge-type-list__item"
                  }
                  onClick={() => onSelect(type.id)}
                >
                  {type.name}
                </button>
                {projectWritable ? (
                  <div className="knowledge-type-list__actions">
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => onEdit(type)}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => onDelete(type)}
                    >
                      ×
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
