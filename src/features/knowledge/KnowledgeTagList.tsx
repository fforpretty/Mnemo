import { Icon } from "../../components/Icon";
import { PageHeader } from "../../components/PageHeader";
import { useT } from "../../i18n";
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
  const t = useT();

  return (
    <section
      className="panel knowledge-tag-panel"
      aria-label={t("knowledge.workspace.aria.tags")}
    >
      <div className="panel-toolbar">
        <PageHeader title={t("knowledge.tags.title")} />
        <button
          type="button"
          className="button--quiet button--sm"
          disabled={!projectWritable}
          onClick={onCreate}
        >
          <Icon name="plus" size={14} />
          {t("knowledge.tags.new")}
        </button>
      </div>

      {loading ? <p className="status">{t("knowledge.tags.loading")}</p> : null}
      {error ? (
        <div className="knowledge-tag-panel__error">
          <p className="status status--error">{error}</p>
          <button type="button" onClick={onRetry}>
            {t("common.retry")}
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
                {t("knowledge.tags.all")}
              </button>
            </li>
          </ul>

          {tags.length === 0 ? (
            <p className="tree-empty">{t("knowledge.tags.empty")}</p>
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
                        className="icon-button"
                        title={t("knowledge.tags.renameTitle")}
                        aria-label={t("knowledge.tags.renameTitle")}
                        onClick={() => onRename(tag)}
                      >
                        <Icon name="pencil" size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button--danger"
                        title={t("common.delete")}
                        aria-label={t("common.delete")}
                        onClick={() => onDelete(tag)}
                      >
                        <Icon name="trash" size={14} />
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
