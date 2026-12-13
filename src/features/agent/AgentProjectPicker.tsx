import { useEffect, useId, useState } from "react";
import { useT } from "../../i18n";
import { listProjects } from "../../services/projects";
import { formatProjectStatus, type Project } from "../../types/project";
import { filterProjectsByName } from "./agentProjectPickerLogic";

type AgentProjectPickerProps = {
  boundProjectId: string | null;
  /** Return false when leave was cancelled or bind failed — picker stays open. */
  onSelectProject: (projectId: string) => boolean | Promise<boolean>;
  onClearBinding: () => void;
  onClose: () => void;
};

export function AgentProjectPicker({
  boundProjectId,
  onSelectProject,
  onClearBinding,
  onClose,
}: AgentProjectPickerProps) {
  const t = useT();
  const titleId = useId();
  const searchId = useId();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");
  const [selectBusy, setSelectBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const rows = await listProjects(true);
        if (!cancelled) {
          setProjects(rows);
        }
      } catch {
        if (!cancelled) {
          setLoadError(true);
          setProjects([]);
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

  const filtered = filterProjectsByName(projects, filterQuery);

  async function handleSelect(projectId: string) {
    if (selectBusy) {
      return;
    }
    setSelectBusy(true);
    try {
      const ok = await onSelectProject(projectId);
      if (ok) {
        onClose();
      }
    } finally {
      setSelectBusy(false);
    }
  }

  function handleClear() {
    onClearBinding();
    onClose();
  }

  return (
    <div
      className="agent-project-picker"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="agent-project-picker__header">
        <h3 id={titleId} className="agent-project-picker__title">
          {t("agent.picker.title")}
        </h3>
        <button
          type="button"
          className="agent-project-picker__close"
          onClick={onClose}
          disabled={selectBusy}
        >
          {t("common.close")}
        </button>
      </div>

      <label className="agent-project-picker__search" htmlFor={searchId}>
        <span className="visually-hidden">{t("agent.picker.search")}</span>
        <input
          id={searchId}
          type="search"
          value={filterQuery}
          onChange={(event) => setFilterQuery(event.target.value)}
          placeholder={t("agent.picker.search")}
          disabled={loading || selectBusy}
          autoFocus
        />
      </label>

      {loading ? (
        <p className="status">{t("agent.picker.loading")}</p>
      ) : null}
      {loadError ? (
        <p className="status status--error">{t("agent.picker.loadFailed")}</p>
      ) : null}

      {!loading && !loadError && filtered.length === 0 ? (
        <p className="status">{t("agent.picker.noResults")}</p>
      ) : null}

      {!loading && !loadError && filtered.length > 0 ? (
        <ul className="agent-project-picker__list">
          {filtered.map((project) => {
            const selected = project.id === boundProjectId;
            const archived = project.status === "archived";
            return (
              <li key={project.id}>
                <button
                  type="button"
                  className={
                    selected
                      ? "agent-project-picker__item agent-project-picker__item--selected"
                      : "agent-project-picker__item"
                  }
                  disabled={selectBusy}
                  onClick={() => void handleSelect(project.id)}
                >
                  <span className="agent-project-picker__name">
                    {project.name}
                  </span>
                  <span className="agent-project-picker__status">
                    {archived
                      ? t("agent.picker.archived")
                      : formatProjectStatus(project.status)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="agent-project-picker__footer">
        <button
          type="button"
          disabled={boundProjectId === null || selectBusy}
          onClick={handleClear}
        >
          {t("agent.picker.clear")}
        </button>
      </div>
    </div>
  );
}
