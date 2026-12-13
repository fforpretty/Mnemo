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
      <section className="home-hero">
        <p className="home-hero__eyebrow">{t("nav.home.description")}</p>
        <h2 className="home-hero__title">{t("home.greeting")}</h2>
        <p className="home-hero__lede">{t("home.lede")}</p>
      </section>

      <section className="panel home-section">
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
          <ul className="home-list">
            {projects.map((project) => (
              <li key={project.id} className="home-list__item">
                <div className="home-list__body">
                  <div className="home-list__title-row">
                    <h3 className="home-list__name">{project.name}</h3>
                    <span className="status-chip" data-status={project.status}>
                      {formatProjectStatus(project.status)}
                    </span>
                  </div>
                  {project.description ? (
                    <p className="home-list__description">
                      {project.description}
                    </p>
                  ) : null}
                </div>
                <div className="home-list__actions">
                  <button
                    type="button"
                    className="button--quiet button--sm"
                    onClick={() => onBindToAgent?.(project)}
                  >
                    {t("common.askAgent")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="panel home-section">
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
