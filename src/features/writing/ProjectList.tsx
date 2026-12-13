import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { PageHeader } from "../../components/PageHeader";
import { useT } from "../../i18n";
import { formatProjectStatus, type Project } from "../../types/project";

type ProjectListProps = {
  projects: Project[];
  loading: boolean;
  error: string | null;
  showArchived: boolean;
  onShowArchivedChange: (value: boolean) => void;
  onCreate: () => void;
  onOpen: (project: Project) => void;
  /** Explicit action: bind the project to the Agent panel only. */
  onBindToAgent: (project: Project) => void;
  onEdit: (project: Project) => void;
  onArchive: (project: Project) => void;
  onDelete: (project: Project) => void;
  /** Omit when the shell page title already names the surface. */
  title?: string | null;
  /** Short operational note; prefer omitting if shell description covers it. */
  description?: string | null;
  /** Optional quiet note below the toolbar (e.g. Knowledge vs Writing scope). */
  note?: string | null;
};

export function ProjectList({
  projects,
  loading,
  error,
  showArchived,
  onShowArchivedChange,
  onCreate,
  onOpen,
  onBindToAgent,
  onEdit,
  onArchive,
  onDelete,
  title = null,
  description = null,
  note = null,
}: ProjectListProps) {
  const t = useT();
  const showHeading = Boolean(title);

  const filterControl = (
    <label className="checkbox-toggle">
      <input
        type="checkbox"
        checked={showArchived}
        onChange={(event) => onShowArchivedChange(event.target.checked)}
      />
      <span>{t("writing.projects.showArchived")}</span>
    </label>
  );

  const createButton = (
    <button type="button" className="button--primary" onClick={onCreate}>
      <Icon name="plus" size={16} />
      {t("writing.projects.new")}
    </button>
  );

  return (
    <div className="page-stack project-list-page">
      <section className="panel">
        {showHeading ? (
          <>
            <div className="panel-toolbar">
              <PageHeader
                title={title as string}
                description={description ?? undefined}
              />
              {createButton}
            </div>
            {note ? <p className="project-list-page__note">{note}</p> : null}
            <div className="project-list-page__toolbar">{filterControl}</div>
          </>
        ) : (
          <>
            {note ? <p className="project-list-page__note">{note}</p> : null}
            <div className="project-list-page__toolbar">
              {filterControl}
              {createButton}
            </div>
          </>
        )}

        {loading ? <p className="status">{t("writing.projects.loading")}</p> : null}
        {error ? <p className="status status--error">{error}</p> : null}

        {!loading && !error && projects.length === 0 ? (
          <EmptyState
            title={
              showArchived
                ? t("writing.projects.emptyFiltered.title")
                : t("writing.projects.empty.title")
            }
            description={
              showArchived
                ? t("writing.projects.emptyFiltered.description")
                : t("writing.projects.empty.description")
            }
          />
        ) : null}

        {!loading && projects.length > 0 ? (
          <ul className="project-list">
            {projects.map((project) => {
              const archived = project.status === "archived";
              return (
                <li key={project.id} className="project-card">
                  <div className="project-card__main">
                    <div className="project-card__title-row">
                      <h3 className="project-card__name">{project.name}</h3>
                      <span
                        className="status-chip"
                        data-status={project.status}
                      >
                        {formatProjectStatus(project.status)}
                      </span>
                    </div>
                    <p className="project-card__description">
                      {project.description || t("writing.projects.noDescription")}
                    </p>
                    <dl className="project-card__meta">
                      <div>
                        <dt>{t("writing.projects.meta.created")}</dt>
                        <dd>{formatTimestamp(project.created_at)}</dd>
                      </div>
                      <div>
                        <dt>{t("writing.projects.meta.updated")}</dt>
                        <dd>{formatTimestamp(project.updated_at)}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="project-card__actions">
                    <button
                      type="button"
                      className="button--primary"
                      onClick={() => onOpen(project)}
                    >
                      {t("common.open")}
                    </button>
                    <button
                      type="button"
                      className="button--quiet"
                      onClick={() => onBindToAgent(project)}
                    >
                      {t("common.askAgent")}
                    </button>
                    <div className="project-card__icon-actions">
                      <button
                        type="button"
                        className="icon-button"
                        title={t("common.edit")}
                        aria-label={t("common.edit")}
                        disabled={archived}
                        onClick={() => onEdit(project)}
                      >
                        <Icon name="pencil" size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title={
                          archived
                            ? t("writing.projects.archived")
                            : t("writing.projects.archive")
                        }
                        aria-label={
                          archived
                            ? t("writing.projects.archived")
                            : t("writing.projects.archive")
                        }
                        disabled={archived}
                        onClick={() => onArchive(project)}
                      >
                        <Icon name="database" size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button--danger"
                        title={t("writing.projects.delete")}
                        aria-label={t("writing.projects.delete")}
                        onClick={() => onDelete(project)}
                      >
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}
