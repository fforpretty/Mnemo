import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { formatProjectStatus, type Project } from "../../types/project";

type ProjectListProps = {
  projects: Project[];
  loading: boolean;
  error: string | null;
  showArchived: boolean;
  onShowArchivedChange: (value: boolean) => void;
  onCreate: () => void;
  onOpen: (project: Project) => void;
  onEdit: (project: Project) => void;
  onArchive: (project: Project) => void;
  title?: string;
  description?: string;
};

export function ProjectList({
  projects,
  loading,
  error,
  showArchived,
  onShowArchivedChange,
  onCreate,
  onOpen,
  onEdit,
  onArchive,
  title = "Projects",
  description = "Create and open writing projects stored in the local database.",
}: ProjectListProps) {
  return (
    <div className="page-stack project-list-page">
      <section className="panel">
        <div className="panel-toolbar">
          <PageHeader title={title} description={description} />
          <button type="button" onClick={onCreate}>
            New project
          </button>
        </div>

        <label className="project-list__filter">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => onShowArchivedChange(event.target.checked)}
          />
          Show archived projects
        </label>

        {loading ? <p className="status">Loading projects…</p> : null}
        {error ? <p className="status status--error">{error}</p> : null}

        {!loading && !error && projects.length === 0 ? (
          <EmptyState
            title={showArchived ? "No projects found" : "No projects yet"}
            description={
              showArchived
                ? "There are no projects in the database, or none match this filter."
                : "Create a project to start organizing volumes and chapters. Data is saved locally in SQLite. Archived projects are hidden until you enable the filter above."
            }
          />
        ) : null}

        {!loading && projects.length > 0 ? (
          <ul className="project-list">
            {projects.map((project) => {
              const archived = project.status === "archived";
              return (
                <li key={project.id} className="project-list__item">
                  <div className="project-list__body">
                    <h3 className="project-list__name">{project.name}</h3>
                    <p className="project-list__description">
                      {project.description || "No description"}
                    </p>
                    <dl className="project-list__meta">
                      <div>
                        <dt>Status</dt>
                        <dd>{formatProjectStatus(project.status)}</dd>
                      </div>
                      <div>
                        <dt>Created</dt>
                        <dd>{formatTimestamp(project.created_at)}</dd>
                      </div>
                      <div>
                        <dt>Updated</dt>
                        <dd>{formatTimestamp(project.updated_at)}</dd>
                      </div>
                    </dl>
                  </div>
                  <div className="project-list__actions">
                    <button type="button" onClick={() => onOpen(project)}>
                      Open
                    </button>
                    <button
                      type="button"
                      disabled={archived}
                      onClick={() => onEdit(project)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={archived}
                      onClick={() => onArchive(project)}
                    >
                      {archived ? "Archived" : "Archive"}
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
