import { EmptyState } from "../../components/EmptyState";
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
  /** Clicking the card binds Agent only — does not open the workspace. */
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
    <label className="project-list__filter">
      <input
        type="checkbox"
        checked={showArchived}
        onChange={(event) => onShowArchivedChange(event.target.checked)}
      />
      {t("writing.projects.showArchived")}
    </label>
  );

  const createButton = (
    <button type="button" onClick={onCreate}>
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
            {filterControl}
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
                <li
                  key={project.id}
                  className="project-list__item"
                  onClick={() => onBindToAgent(project)}
                >
                  <div className="project-list__body">
                    <h3 className="project-list__name">{project.name}</h3>
                    <p className="project-list__description">
                      {project.description || t("writing.projects.noDescription")}
                    </p>
                    <dl className="project-list__meta">
                      <div>
                        <dt>{t("common.status")}</dt>
                        <dd>{formatProjectStatus(project.status)}</dd>
                      </div>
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
                  <div
                    className="project-list__actions"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="button--primary"
                      onClick={() => onOpen(project)}
                    >
                      {t("common.open")}
                    </button>
                    <button
                      type="button"
                      disabled={archived}
                      onClick={() => onEdit(project)}
                    >
                      {t("common.edit")}
                    </button>
                    <button
                      type="button"
                      disabled={archived}
                      onClick={() => onArchive(project)}
                    >
                      {archived
                        ? t("writing.projects.archived")
                        : t("writing.projects.archive")}
                    </button>
                    <button
                      type="button"
                      className="button--danger"
                      onClick={() => onDelete(project)}
                    >
                      {t("writing.projects.delete")}
                    </button>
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
