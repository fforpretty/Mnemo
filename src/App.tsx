import { useEffect, useRef, useState } from "react";
import {
  AgentWorkspace,
  type AgentWorkspaceHandle,
} from "./features/agent/AgentWorkspace";
import {
  applyRouteWorkspaceProjectId,
  bindAgentProjectId,
  clearAfterProjectDeleted,
  clearAfterProjectNotFound,
  clearAfterRestoreSuccess,
  clearAgentBoundProjectContext,
  type AgentProjectContextState,
} from "./features/agent/agentContext";
import { installWorkspaceSaveShortcut } from "./features/workspaceSaveShortcut";
import { installWorkspaceSearchShortcut } from "./features/workspaceSearchShortcut";
import { installAppCloseGuard } from "./features/writing/appCloseGuard";
import { EditorLeaveDialog } from "./features/writing/EditorLeaveDialog";
import { requestLeaveWorkspace } from "./features/writing/editorSession";
import { AppShell } from "./layouts/AppShell";
import {
  consumeKnowledgeDeepLink,
  setKnowledgeDeepLink,
  type KnowledgeDeepLink,
} from "./navigation/knowledgeDeepLink";
import {
  consumeWritingDeepLink,
  setWritingDeepLink,
  type WritingDeepLink,
} from "./navigation/writingDeepLink";
import type { AppPage } from "./navigation/types";
import { HomePage } from "./pages/HomePage";
import { KnowledgePage } from "./pages/KnowledgePage";
import { shouldBlockNavigateDuringRestore } from "./pages/settingsDataOps";
import { SettingsPage } from "./pages/SettingsPage";
import { WritingPage } from "./pages/WritingPage";
import { getProject } from "./services/projects";
import type { SearchHit } from "./services/search";

export function App() {
  const [activePage, setActivePage] = useState<AppPage>("home");
  const [navigating, setNavigating] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [knowledgeDeepLink, setKnowledgeDeepLinkState] =
    useState<KnowledgeDeepLink | null>(null);
  const [writingDeepLink, setWritingDeepLinkState] =
    useState<WritingDeepLink | null>(null);
  /**
   * routeWorkspaceProjectId: Main Writing/Knowledge open project (route fact).
   * agentBoundProjectId: Agent Search/Ask binding; retained when route is null.
   */
  const [projectContext, setProjectContext] = useState<AgentProjectContextState>(
    {
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    },
  );
  /** Bumps only on Restore success; AgentWorkspace listens without remounting. */
  const [restoreGeneration, setRestoreGeneration] = useState(0);
  const agentWorkspaceRef = useRef<AgentWorkspaceHandle>(null);

  useEffect(() => installAppCloseGuard(), []);
  useEffect(() => installWorkspaceSaveShortcut(), []);

  function clearDeepLinks() {
    consumeKnowledgeDeepLink();
    setKnowledgeDeepLinkState(null);
    consumeWritingDeepLink();
    setWritingDeepLinkState(null);
  }

  /**
   * Writing/Knowledge report route workspace only.
   * Non-null syncs Agent binding; null clears route without clearing binding.
   * Functional update so rapid unmount→remount reports do not race.
   */
  function reportRouteWorkspaceProjectId(nextId: string | null) {
    setProjectContext((prev) => applyRouteWorkspaceProjectId(prev, nextId));
  }

  function handleRestoreSucceeded() {
    clearDeepLinks();
    // Unified Restore cleanup (C2-B4-B1): clear route + bound together.
    // Do not use reportRouteWorkspaceProjectId(null) — that retains binding.
    setProjectContext((prev) => clearAfterRestoreSuccess(prev));
    setRestoreGeneration((generation) => generation + 1);
    setActivePage("settings");
  }

  /**
   * Writing/Knowledge notify only after deleteProject succeeds.
   * Functional update uses latest projectContext — never a stale capture from
   * when the confirm dialog opened. Archive must not call this.
   */
  function handleProjectDeleted(deletedProjectId: string) {
    setProjectContext((prev) =>
      clearAfterProjectDeleted(prev, deletedProjectId),
    );
  }

  /**
   * AgentWorkspace / Writing / Knowledge notify only for explicit NOT_FOUND.
   * Functional update: stale NotFound for project A cannot clear a later bound B.
   */
  function handleProjectNotFound(failedProjectId: string) {
    setProjectContext((prev) =>
      clearAfterProjectNotFound(prev, failedProjectId),
    );
  }

  /**
   * C3: clear Agent binding only. Keeps route and current page.
   * Project Results reset via AgentWorkspace bound A→null (Global Transcript kept).
   */
  function clearAgentBinding() {
    setProjectContext((prev) => clearAgentBoundProjectContext(prev));
  }

  /**
   * C3: bind Agent only (Home / Writing / Knowledge card click).
   * Does not navigate or change route workspace.
   */
  function bindAgentProjectOnly(projectId: string) {
    setProjectContext((prev) => bindAgentProjectId(prev, projectId));
  }

  /**
   * C3: bind Agent to projectId and open Writing workspace (project-only deep link).
   * Cancelling leave leaves binding/route/page unchanged.
   */
  async function bindAgentProjectAndOpenWorkspace(
    projectId: string,
  ): Promise<boolean> {
    if (navigating || restoreBusy) {
      return false;
    }
    try {
      await getProject(projectId);
    } catch {
      return false;
    }
    if (activePage === "writing" || activePage === "knowledge") {
      setNavigating(true);
      try {
        const allowed = await requestLeaveWorkspace();
        if (!allowed) {
          return false;
        }
      } finally {
        setNavigating(false);
      }
    }
    setProjectContext((prev) => bindAgentProjectId(prev, projectId));
    consumeKnowledgeDeepLink();
    setKnowledgeDeepLinkState(null);
    const link: WritingDeepLink = { projectId };
    setWritingDeepLink(link);
    setWritingDeepLinkState(link);
    setActivePage("writing");
    return true;
  }

  async function handleNavigate(page: AppPage) {
    if (page === activePage || navigating) {
      return;
    }
    if (shouldBlockNavigateDuringRestore(restoreBusy, page, activePage)) {
      return;
    }
    if (activePage === "writing" || activePage === "knowledge") {
      setNavigating(true);
      try {
        const allowed = await requestLeaveWorkspace();
        if (!allowed) {
          return;
        }
      } finally {
        setNavigating(false);
      }
    }
    clearDeepLinks();
    setActivePage(page);
  }

  async function openKnowledgeEntry(
    projectId: string,
    entryId: string,
  ): Promise<boolean> {
    if (navigating || restoreBusy) {
      return false;
    }
    if (activePage === "writing" || activePage === "knowledge") {
      setNavigating(true);
      try {
        const allowed = await requestLeaveWorkspace();
        if (!allowed) {
          return false;
        }
      } finally {
        setNavigating(false);
      }
    }
    consumeWritingDeepLink();
    setWritingDeepLinkState(null);
    const link = { projectId, entryId };
    setKnowledgeDeepLink(link);
    setKnowledgeDeepLinkState(link);
    setActivePage("knowledge");
    return true;
  }

  async function openWritingChapter(
    projectId: string,
    chapterId: string,
  ): Promise<boolean> {
    if (navigating || restoreBusy) {
      return false;
    }
    if (activePage === "writing" || activePage === "knowledge") {
      setNavigating(true);
      try {
        const allowed = await requestLeaveWorkspace();
        if (!allowed) {
          return false;
        }
      } finally {
        setNavigating(false);
      }
    }
    consumeKnowledgeDeepLink();
    setKnowledgeDeepLinkState(null);
    const link = { projectId, chapterId };
    setWritingDeepLink(link);
    setWritingDeepLinkState(link);
    setActivePage("writing");
    return true;
  }

  function handleKnowledgeDeepLinkConsumed() {
    consumeKnowledgeDeepLink();
    setKnowledgeDeepLinkState(null);
  }

  function handleWritingDeepLinkConsumed() {
    consumeWritingDeepLink();
    setWritingDeepLinkState(null);
  }

  async function handleSearchSelect(hit: SearchHit) {
    if (hit.kind === "chapter") {
      await openWritingChapter(hit.project_id, hit.id);
    } else {
      await openKnowledgeEntry(hit.project_id, hit.id);
    }
  }

  useEffect(() => {
    return installWorkspaceSearchShortcut(() => ({
      focusAgentInput: () => {
        window.requestAnimationFrame(() => {
          agentWorkspaceRef.current?.focusInput();
        });
      },
    }));
  }, []);

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={(page) => void handleNavigate(page)}
        navigationLocked={restoreBusy}
        agentPanel={
          <AgentWorkspace
            ref={agentWorkspaceRef}
            projectId={projectContext.agentBoundProjectId}
            restoreGeneration={restoreGeneration}
            onProjectNotFound={handleProjectNotFound}
            onBindProject={(projectId) =>
              bindAgentProjectAndOpenWorkspace(projectId)
            }
            onClearBinding={clearAgentBinding}
            onOpenChapter={openWritingChapter}
            onOpenKnowledgeEntry={openKnowledgeEntry}
            onSelectSearchHit={(hit) => void handleSearchSelect(hit)}
          />
        }
      >
        {renderPage(activePage, {
          knowledgeDeepLink,
          writingDeepLink,
          onKnowledgeDeepLinkConsumed: handleKnowledgeDeepLinkConsumed,
          onWritingDeepLinkConsumed: handleWritingDeepLinkConsumed,
          onOpenKnowledgeEntry: openKnowledgeEntry,
          onOpenWritingChapter: openWritingChapter,
          onBindProjectToAgent: bindAgentProjectOnly,
          onWorkspaceProjectIdChange: reportRouteWorkspaceProjectId,
          onProjectDeleted: handleProjectDeleted,
          onProjectNotFound: handleProjectNotFound,
          onRestoreSucceeded: handleRestoreSucceeded,
          onRestoreBusyChange: setRestoreBusy,
        })}
      </AppShell>
      <EditorLeaveDialog />
    </>
  );
}

type PageCallbacks = {
  knowledgeDeepLink: KnowledgeDeepLink | null;
  writingDeepLink: WritingDeepLink | null;
  onKnowledgeDeepLinkConsumed: () => void;
  onWritingDeepLinkConsumed: () => void;
  onOpenKnowledgeEntry: (projectId: string, entryId: string) => Promise<boolean>;
  onOpenWritingChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  onBindProjectToAgent: (projectId: string) => void;
  onWorkspaceProjectIdChange: (projectId: string | null) => void;
  onProjectDeleted: (deletedProjectId: string) => void;
  onProjectNotFound: (failedProjectId: string) => void;
  onRestoreSucceeded: () => void;
  onRestoreBusyChange: (busy: boolean) => void;
};

function renderPage(page: AppPage, callbacks: PageCallbacks) {
  switch (page) {
    case "home":
      return (
        <HomePage
          onBindToAgent={(project) =>
            callbacks.onBindProjectToAgent(project.id)
          }
          onOpenWritingChapter={callbacks.onOpenWritingChapter}
          onOpenKnowledgeEntry={callbacks.onOpenKnowledgeEntry}
        />
      );
    case "writing":
      return (
        <WritingPage
          deepLink={callbacks.writingDeepLink}
          onDeepLinkConsumed={callbacks.onWritingDeepLinkConsumed}
          onWorkspaceProjectIdChange={callbacks.onWorkspaceProjectIdChange}
          onBindProjectToAgent={callbacks.onBindProjectToAgent}
          onProjectDeleted={callbacks.onProjectDeleted}
          onProjectNotFound={callbacks.onProjectNotFound}
          onOpenKnowledgeEntry={(projectId, entryId) =>
            void callbacks.onOpenKnowledgeEntry(projectId, entryId)
          }
        />
      );
    case "knowledge":
      return (
        <KnowledgePage
          deepLink={callbacks.knowledgeDeepLink}
          onDeepLinkConsumed={callbacks.onKnowledgeDeepLinkConsumed}
          onWorkspaceProjectIdChange={callbacks.onWorkspaceProjectIdChange}
          onBindProjectToAgent={callbacks.onBindProjectToAgent}
          onProjectDeleted={callbacks.onProjectDeleted}
          onProjectNotFound={callbacks.onProjectNotFound}
        />
      );
    case "settings":
      return (
        <SettingsPage
          onRestoreSucceeded={callbacks.onRestoreSucceeded}
          onRestoreBusyChange={callbacks.onRestoreBusyChange}
        />
      );
  }
}
