import { Icon } from "../../components/Icon";
import { PageHeader } from "../../components/PageHeader";
import { knowledgeTypeDisplayName, useT } from "../../i18n";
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
  const t = useT();
  const builtins = types.filter((item) => item.is_builtin);
  const customs = types.filter((item) => !item.is_builtin);

  return (
    <aside
      className="panel panel--rail"
      aria-label={t("knowledge.workspace.aria.types")}
    >
      <div className="panel-toolbar">
        <PageHeader title={t("knowledge.types.title")} />
        <button
          type="button"
          className="button--quiet button--sm"
          disabled={!projectWritable}
          onClick={onCreate}
        >
          <Icon name="plus" size={14} />
          {t("knowledge.types.new")}
        </button>
      </div>

      {loading ? (
        <p className="status">{t("knowledge.types.loading")}</p>
      ) : null}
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
            {t("knowledge.types.all")}
          </button>
        </li>
      </ul>

      {builtins.length > 0 ? (
        <div className="knowledge-type-group">
          <h3 className="knowledge-type-group__title">
            {t("knowledge.types.builtin")}
          </h3>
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
                  {knowledgeTypeDisplayName(type)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="knowledge-type-group">
        <h3 className="knowledge-type-group__title">
          {t("knowledge.types.custom")}
        </h3>
        {customs.length === 0 ? (
          <p className="tree-empty">{t("knowledge.types.emptyCustom")}</p>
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
                      className="icon-button"
                      title={t("common.edit")}
                      aria-label={t("common.edit")}
                      onClick={() => onEdit(type)}
                    >
                      <Icon name="pencil" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-button icon-button--danger"
                      title={t("common.delete")}
                      aria-label={t("common.delete")}
                      onClick={() => onDelete(type)}
                    >
                      <Icon name="trash" size={14} />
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
