import { useEffect, useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { useT } from "../i18n";
import { listProjects } from "../services/projects";
import { formatProjectStatus, type Project } from "../types/project";

type HomePageProps = {
  /** Bind project to Agent only — does not open Writing. */
  onBindToAgent?: (project: Project) => void;
};

export function HomePage({ onBindToAgent }: HomePageProps) {
  const t = useT();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadFailed(false);
      try {
        const rows = await listProjects();
        if (!cancelled) {
          setProjects(rows.slice(0, 5));
        }
      } catch {
        if (!cancelled) {
          setLoadFailed(true);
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
        <p className="home-page__lede">{t("home.lede")}</p>
      </section>

      <section className="panel">
        <PageHeader title={t("home.recentProjects")} />
        {loading ? <p className="status">{t("home.loading")}</p> : null}
        {loadFailed ? (
          <p className="status status--error">{t("errors.generic")}</p>
        ) : null}
        {!loading && !loadFailed && projects.length === 0 ? (
          <EmptyState
            title={t("home.empty.title")}
            description={t("home.empty.description")}
          />
        ) : null}
        {!loading && projects.length > 0 ? (
          <ul className="project-list project-list--compact">
            {projects.map((project) => (
              <li
                key={project.id}
                className="project-list__item"
                onClick={() => onBindToAgent?.(project)}
              >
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
          title={t("home.recentlyEdited")}
          description={t("home.recentlyEdited.description")}
        />
        {!loading ? (
          <p className="home-page__quiet-empty">{t("home.nothingEdited")}</p>
        ) : null}
      </section>
    </div>
  );
}
