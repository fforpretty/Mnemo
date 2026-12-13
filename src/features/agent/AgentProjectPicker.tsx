import { useEffect, useId, useState } from "react";
import { Icon } from "../../components/Icon";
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
  const showGlobalOption = filterQuery.trim().length === 0;
  const globalSelected = boundProjectId === null;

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

  function handleSelectGlobal() {
    if (selectBusy) {
      return;
    }
    if (boundProjectId !== null) {
      onClearBinding();
    }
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
          aria-label={t("common.close")}
        >
          <Icon name="close" size={16} aria-hidden />
        </button>
      </div>

      <label className="agent-project-picker__search" htmlFor={searchId}>
        <Icon name="search" size={15} aria-hidden />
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

      {!loading && !loadError ? (
        <ul className="agent-project-picker__list">
          {showGlobalOption ? (
            <li>
              <button
                type="button"
                className={
                  globalSelected
                    ? "agent-project-picker__item agent-project-picker__item--selected"
                    : "agent-project-picker__item"
                }
                disabled={selectBusy}
                onClick={handleSelectGlobal}
              >
                <span className="agent-project-picker__row">
                  <span className="agent-project-picker__name">
                    {t("agent.workspace.noProject")}
                  </span>
                  {globalSelected ? (
                    <Icon name="check" size={14} aria-hidden />
                  ) : null}
                </span>
                <span className="agent-project-picker__hint">
                  {t("agent.picker.globalHint")}
                </span>
              </button>
            </li>
          ) : null}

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
                  <span className="agent-project-picker__row">
                    <span className="agent-project-picker__name">
                      {project.name}
                    </span>
                    <span
                      className="status-chip"
                      data-status={project.status}
                    >
                      {archived
                        ? t("agent.picker.archived")
                        : formatProjectStatus(project.status)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {!loading && !loadError && filtered.length === 0 && !showGlobalOption ? (
        <p className="status">{t("agent.picker.noResults")}</p>
      ) : null}
    </div>
  );
}
