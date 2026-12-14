import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { subscribeAgentDataChanged } from "../features/agent/agentDataChanged";
import { notifyAppAfterProjectListAction } from "../features/agent/projectDeletedNotify";
import { notifyAppAfterProjectNotFound } from "../features/agent/projectNotFoundNotify";
import {
  ProjectFormDialog,
  type ProjectFormValues,
} from "../features/writing/ProjectFormDialog";
import { ProjectList } from "../features/writing/ProjectList";
import type { AgentChapterAttach } from "../features/agent/agentChapterAttach";
import { ProjectWorkspace } from "../features/writing/ProjectWorkspace";
import { useT } from "../i18n";
import type { WritingDeepLink } from "../navigation/writingDeepLink";
import {
  archiveProject,
  createProject,
  deleteProject,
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

type ConfirmState =
  | { kind: "closed" }
  | { kind: "archive"; project: Project }
  | { kind: "delete"; project: Project };

type WritingPageProps = {
  deepLink?: WritingDeepLink | null;
  /**
   * App session memory: reopen this project after leaving Writing (e.g. Home)
   * unless the user explicitly returned to the list.
   */
  restoreProjectId?: string | null;
  onDeepLinkConsumed?: () => void;
  /** Reports Main route workspace project only (null = not in a project view). */
  onWorkspaceProjectIdChange?: (projectId: string | null) => void;
  /**
   * App session memory for Writing restore. Pass id when workspace is open;
   * pass null only for intentional leave to list (not page unmount).
   */
  onRememberWorkspaceProjectId?: (projectId: string | null) => void;
  /** App-owned: card click binds Agent only (does not open workspace). */
  onBindProjectToAgent?: (projectId: string) => void;
  /** Reports the open Writing chapter for Agent context affordances. */
  onWritingChapterChange?: (chapter: AgentChapterAttach | null) => void;
  /** Writing selection “Add to chat” — attach excerpt + focus Agent input. */
  onAddSelectionToChat?: (input: {
    text: string;
    sourceLabel: string;
    projectId: string;
    chapterId: string;
  }) => void;
  /** App-owned: notify only after deleteProject succeeds (never archive). */
  onProjectDeleted?: (deletedProjectId: string) => void;
  /** App-owned: notify only for explicit getProject NOT_FOUND. */
  onProjectNotFound?: (failedProjectId: string) => void;
  onOpenKnowledgeEntry: (projectId: string, entryId: string) => void;
};

export function WritingPage({
  deepLink = null,
  restoreProjectId = null,
  onDeepLinkConsumed,
  onWorkspaceProjectIdChange,
  onRememberWorkspaceProjectId,
  onBindProjectToAgent,
  onWritingChapterChange,
  onAddSelectionToChat,
  onProjectDeleted,
  onProjectNotFound,
  onOpenKnowledgeEntry,
}: WritingPageProps) {
  const translate = useT();
  const [view, setView] = useState<View>(() =>
    restoreProjectId
      ? { kind: "workspace", projectId: restoreProjectId }
      : { kind: "list" },
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [workspaceProject, setWorkspaceProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<unknown | null>(null);
  const [dialog, setDialog] = useState<DialogState>({ kind: "closed" });
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<unknown | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>({ kind: "closed" });
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [pendingChapterId, setPendingChapterId] = useState<string | null>(null);
  const onDeepLinkConsumedRef = useRef(onDeepLinkConsumed);
  onDeepLinkConsumedRef.current = onDeepLinkConsumed;
  const onWorkspaceProjectIdChangeRef = useRef(onWorkspaceProjectIdChange);
  onWorkspaceProjectIdChangeRef.current = onWorkspaceProjectIdChange;
  const onRememberWorkspaceProjectIdRef = useRef(onRememberWorkspaceProjectId);
  onRememberWorkspaceProjectIdRef.current = onRememberWorkspaceProjectId;
  const onProjectNotFoundRef = useRef(onProjectNotFound);
  onProjectNotFoundRef.current = onProjectNotFound;

  useEffect(() => {
    if (!deepLink) {
      return;
    }
    setView({ kind: "workspace", projectId: deepLink.projectId });
    setPendingChapterId(deepLink.chapterId ?? null);
    onDeepLinkConsumedRef.current?.();
  }, [deepLink]);

  useEffect(() => {
    const open =
      view.kind === "workspace" &&
      workspaceProject !== null &&
      workspaceProject.id === view.projectId;
    onWorkspaceProjectIdChangeRef.current?.(open ? workspaceProject.id : null);
    if (open) {
      onRememberWorkspaceProjectIdRef.current?.(workspaceProject.id);
    }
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
      setListError(error);
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    return subscribeAgentDataChanged(() => {
      void refreshProjects();
      if (view.kind !== "workspace") {
        return;
      }
      const projectId = view.projectId;
      void getProject(projectId)
        .then((project) => {
          setWorkspaceProject(project);
          setActionError(null);
        })
        .catch((error) => {
          setActionError(error);
          setPendingChapterId(null);
          setView({ kind: "list" });
          onRememberWorkspaceProjectIdRef.current?.(null);
          notifyAppAfterProjectNotFound({
            error,
            projectId,
            onProjectNotFound: onProjectNotFoundRef.current,
          });
        });
    });
  }, [refreshProjects, view]);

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
          setActionError(error);
          setPendingChapterId(null);
          setView({ kind: "list" });
          onRememberWorkspaceProjectIdRef.current?.(null);
          notifyAppAfterProjectNotFound({
            error,
            projectId: tokenProjectId,
            onProjectNotFound: onProjectNotFoundRef.current,
          });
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
      setDialogError(error);
    } finally {
      setDialogBusy(false);
    }
  }

  async function runConfirmedAction() {
    if (confirm.kind === "closed" || confirmBusy) {
      return;
    }
    const project = confirm.project;
    const action = confirm.kind;
    setConfirmBusy(true);
    setActionError(null);
    try {
      if (action === "archive") {
        await archiveProject(project.id);
      } else {
        await deleteProject(project.id);
      }
      setConfirm({ kind: "closed" });
      // App clears Agent binding when deleted id matches; archive never notifies.
      notifyAppAfterProjectListAction({
        action,
        projectId: project.id,
        onProjectDeleted,
      });
      if (view.kind === "workspace" && view.projectId === project.id) {
        setView({ kind: "list" });
        setPendingChapterId(null);
        onRememberWorkspaceProjectId?.(null);
      }
      await refreshProjects();
    } catch (error) {
      setActionError(error);
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <>
      {actionError != null ? (
        <p className="status status--error banner-error">
          {translate("errors.generic")}
        </p>
      ) : null}

      {view.kind === "list" ? (
        <ProjectList
          projects={projects}
          loading={loading}
          error={listError != null ? translate("errors.generic") : null}
          showArchived={showArchived}
          onShowArchivedChange={setShowArchived}
          onCreate={() => {
            setDialogError(null);
            setDialog({ kind: "create" });
          }}
          onOpen={(project) => setView({ kind: "workspace", projectId: project.id })}
          onBindToAgent={(project) => onBindProjectToAgent?.(project.id)}
          onEdit={(project) => {
            setDialogError(null);
            setDialog({ kind: "edit", project });
          }}
          onArchive={(project) =>
            setConfirm({ kind: "archive", project })
          }
          onDelete={(project) =>
            setConfirm({ kind: "delete", project })
          }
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
            onWritingChapterChange?.(null);
            onRememberWorkspaceProjectId?.(null);
            void refreshProjects();
          }}
          onOpenKnowledgeEntry={(entryId) =>
            onOpenKnowledgeEntry(workspaceProject.id, entryId)
          }
          onWritingChapterChange={onWritingChapterChange}
          onAddSelectionToChat={onAddSelectionToChat}
        />
      ) : (
        <p className="status">{translate("writing.projects.opening")}</p>
      )}

      {dialog.kind !== "closed" ? (
        <ProjectFormDialog
          mode={dialog.kind === "create" ? "create" : "edit"}
          initial={dialog.kind === "edit" ? dialog.project : null}
          busy={dialogBusy}
          error={dialogError != null ? translate("errors.generic") : null}
          onClose={() => {
            if (!dialogBusy) {
              setDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleSubmit}
        />
      ) : null}

      {confirm.kind !== "closed" ? (
        <ConfirmDialog
          title={
            confirm.kind === "delete"
              ? translate("writing.projects.deleteTitle")
              : translate("writing.projects.archiveTitle")
          }
          message={
            confirm.kind === "delete"
              ? translate("writing.projects.deleteConfirm", {
                  name: confirm.project.name,
                })
              : translate("writing.projects.archiveConfirm", {
                  name: confirm.project.name,
                })
          }
          confirmLabel={
            confirm.kind === "delete"
              ? translate("writing.projects.delete")
              : translate("writing.projects.archive")
          }
          busy={confirmBusy}
          danger={confirm.kind === "delete"}
          onCancel={() => {
            if (!confirmBusy) {
              setConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void runConfirmedAction()}
        />
      ) : null}
    </>
  );
}
