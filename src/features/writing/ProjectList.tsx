import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { formatProjectStatus, type Project } from "../../types/project";

type ProjectListProps = {
  projects: Project[];
  loading: boolean;
  error: string | null;
  onCreate: () => void;
  onOpen: (project: Project) => void;
  onEdit: (project: Project) => void;
  onArchive: (project: Project) => void;
};

export function ProjectList({
  projects,
  loading,
  error,
  onCreate,
  onOpen,
  onEdit,
  onArchive,
}: ProjectListProps) {
  return (
    <div className="page-stack project-list-page">
      <section className="panel">
        <div className="panel-toolbar">
          <PageHeader
            title="Projects"
            description="Create and open writing projects stored in the local database."
          />
          <button type="button" onClick={onCreate}>
            New project
          </button>
        </div>

        {loading ? <p className="status">Loading projects…</p> : null}
        {error ? <p className="status status--error">{error}</p> : null}

        {!loading && !error && projects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            description="Create a project to start organizing volumes and chapters. Data is saved locally in SQLite."
          />
        ) : null}

        {!loading && projects.length > 0 ? (
          <ul className="project-list">
            {projects.map((project) => (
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
                  <button type="button" onClick={() => onEdit(project)}>
                    Edit
                  </button>
                  <button type="button" onClick={() => onArchive(project)}>
                    Archive
                  </button>
                </div>
              </li>
            ))}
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
