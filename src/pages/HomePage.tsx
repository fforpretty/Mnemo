import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { AppError } from "../services/errors";
import { listProjects } from "../services/projects";
import { formatProjectStatus, type Project } from "../types/project";

export function HomePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const rows = await listProjects();
        if (!cancelled) {
          setProjects(rows.slice(0, 5));
        }
      } catch (err) {
        if (!cancelled) {
          setError(formatError(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page-stack home-page">
      <section className="panel panel--welcome">
        <p className="home-page__lede">
          Local-first writing and project knowledge. Open Writing to create or
          continue a project.
        </p>
      </section>

      <section className="panel">
        <PageHeader title="Recent projects" />
        {loading ? <p className="status">Loading…</p> : null}
        {error ? <p className="status status--error">{error}</p> : null}
        {!loading && !error && projects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            description="Create a project from the Writing page. Projects are stored in the local SQLite database."
          />
        ) : null}
        {!loading && projects.length > 0 ? (
          <ul className="project-list project-list--compact">
            {projects.map((project) => (
              <li key={project.id} className="project-list__item">
                <div className="project-list__body">
                  <h3 className="project-list__name">{project.name}</h3>
                  <p className="project-list__description">
                    {formatProjectStatus(project.status)}
                    {project.description ? ` · ${project.description}` : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="panel">
        <PageHeader
          title="Recently edited"
          description="Chapters and knowledge entries you open will appear here."
        />
        {!loading ? (
          <p className="home-page__quiet-empty">Nothing edited yet.</p>
        ) : null}
      </section>
    </div>
  );
}

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
