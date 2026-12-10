import { useCallback, useEffect, useRef, useState } from "react";
import {
  ProjectFormDialog,
  type ProjectFormValues,
} from "../features/writing/ProjectFormDialog";
import { ProjectList } from "../features/writing/ProjectList";
import { ProjectWorkspace } from "../features/writing/ProjectWorkspace";
import type { WritingDeepLink } from "../navigation/writingDeepLink";
import { AppError } from "../services/errors";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  updateProject,
} from "../services/projects";
import type { Project } from "../types/project";

type View =
  | { kind: "list" }
  | { kind: "workspace"; projectId: string };

type DialogState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; project: Project };

type WritingPageProps = {
  deepLink?: WritingDeepLink | null;
  onDeepLinkConsumed?: () => void;
  onWorkspaceProjectIdChange?: (projectId: string | null) => void;
  onOpenKnowledgeEntry: (projectId: string, entryId: string) => void;
};

export function WritingPage({
  deepLink = null,
  onDeepLinkConsumed,
  onWorkspaceProjectIdChange,
  onOpenKnowledgeEntry,
}: WritingPageProps) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [projects, setProjects] = useState<Project[]>([]);
  const [workspaceProject, setWorkspaceProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: "closed" });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [pendingChapterId, setPendingChapterId] = useState<string | null>(null);
  const onDeepLinkConsumedRef = useRef(onDeepLinkConsumed);
  onDeepLinkConsumedRef.current = onDeepLinkConsumed;
  const onWorkspaceProjectIdChangeRef = useRef(onWorkspaceProjectIdChange);
  onWorkspaceProjectIdChangeRef.current = onWorkspaceProjectIdChange;

  useEffect(() => {
    if (!deepLink) {
      return;
    }
    setView({ kind: "workspace", projectId: deepLink.projectId });
    setPendingChapterId(deepLink.chapterId);
    onDeepLinkConsumedRef.current?.();
  }, [deepLink]);

  useEffect(() => {
    const open =
      view.kind === "workspace" &&
      workspaceProject !== null &&
      workspaceProject.id === view.projectId;
    onWorkspaceProjectIdChangeRef.current?.(open ? workspaceProject.id : null);
  }, [view, workspaceProject]);

  useEffect(() => {
    return () => {
      onWorkspaceProjectIdChangeRef.current?.(null);
    };
  }, []);

  const refreshProjects = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const rows = await listProjects(showArchived);
      setProjects(rows);
    } catch (error) {
      setListError(formatError(error));
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    if (view.kind !== "workspace") {
      setWorkspaceProject(null);
      return;
    }

    let cancelled = false;
    const tokenProjectId = view.projectId;
    void (async () => {
      try {
        const project = await getProject(tokenProjectId);
        if (!cancelled) {
          setWorkspaceProject(project);
          setActionError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setActionError(formatError(error));
          setPendingChapterId(null);
          setView({ kind: "list" });
          await refreshProjects();
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [view, refreshProjects]);

  async function handleSubmit(values: ProjectFormValues) {
    setDialogBusy(true);
    setDialogError(null);
    try {
      if (dialog.kind === "create") {
        await createProject(values);
      } else if (dialog.kind === "edit") {
        await updateProject({
          id: dialog.project.id,
          ...values,
        });
      }
      setDialog({ kind: "closed" });
      await refreshProjects();
      if (view.kind === "workspace" && dialog.kind === "edit") {
        const refreshed = await getProject(dialog.project.id);
        setWorkspaceProject(refreshed);
      }
    } catch (error) {
      setDialogError(formatError(error));
    } finally {
      setDialogBusy(false);
    }
  }

  async function handleArchive(project: Project) {
    const confirmed = window.confirm(
      `Archive “${project.name}”? It will leave the active list but will not be deleted.`,
    );
    if (!confirmed) {
      return;
    }
    setActionError(null);
    try {
      await archiveProject(project.id);
      if (view.kind === "workspace" && view.projectId === project.id) {
        setView({ kind: "list" });
        setPendingChapterId(null);
      }
      await refreshProjects();
    } catch (error) {
      setActionError(formatError(error));
    }
  }

  return (
    <>
      {actionError ? <p className="status status--error banner-error">{actionError}</p> : null}

      {view.kind === "list" ? (
        <ProjectList
          projects={projects}
          loading={loading}
          error={listError}
          showArchived={showArchived}
          onShowArchivedChange={setShowArchived}
          onCreate={() => {
            setDialogError(null);
            setDialog({ kind: "create" });
          }}
          onOpen={(project) => setView({ kind: "workspace", projectId: project.id })}
          onEdit={(project) => {
            setDialogError(null);
            setDialog({ kind: "edit", project });
          }}
          onArchive={(project) => void handleArchive(project)}
        />
      ) : workspaceProject &&
        view.kind === "workspace" &&
        workspaceProject.id === view.projectId ? (
        <ProjectWorkspace
          project={workspaceProject}
          initialChapterId={pendingChapterId}
          onInitialChapterApplied={() => setPendingChapterId(null)}
          onBack={() => {
            setView({ kind: "list" });
            setPendingChapterId(null);
            void refreshProjects();
          }}
          onOpenKnowledgeEntry={(entryId) =>
            onOpenKnowledgeEntry(workspaceProject.id, entryId)
          }
        />
      ) : (
        <p className="status">Opening project…</p>
      )}

      {dialog.kind !== "closed" ? (
        <ProjectFormDialog
          mode={dialog.kind === "create" ? "create" : "edit"}
          initial={dialog.kind === "edit" ? dialog.project : null}
          busy={dialogBusy}
          error={dialogError}
          onClose={() => {
            if (!dialogBusy) {
              setDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleSubmit}
        />
      ) : null}
    </>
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
