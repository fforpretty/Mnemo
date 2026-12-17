import { useEffect, useRef, useState } from "react";
import {
  AgentWorkspace,
  type AgentWorkspaceHandle,
} from "./features/agent/AgentWorkspace";
import type { AgentChapterAttach } from "./features/agent/agentChapterAttach";
import {
  applyRouteWorkspaceProjectId,
  bindAgentProjectId,
  clearAfterProjectDeleted,
  clearAfterProjectNotFound,
  clearAfterRestoreSuccess,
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
  const [, setProjectContext] = useState<AgentProjectContextState>({
    routeWorkspaceProjectId: null,
    agentBoundProjectId: null,
  });
  /**
   * Last Writing workspace project while navigating away (session memory).
   * Kept on Home/Settings leave; cleared on Back-to-list, delete/NOT_FOUND, Restore.
   */
  const [lastWritingWorkspaceProjectId, setLastWritingWorkspaceProjectId] =
    useState<string | null>(null);
  /**
   * Last Knowledge workspace project while navigating away (session memory).
   * Same lifecycle as Writing restore memory.
   */
  const [lastKnowledgeWorkspaceProjectId, setLastKnowledgeWorkspaceProjectId] =
    useState<string | null>(null);
  /** Bumps only on Restore success; AgentWorkspace listens without remounting. */
  const [restoreGeneration, setRestoreGeneration] = useState(0);
  /** Open Writing chapter for Agent “add current chapter”. */
  const [currentWritingChapter, setCurrentWritingChapter] =
    useState<AgentChapterAttach | null>(null);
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
    setLastWritingWorkspaceProjectId(null);
    setLastKnowledgeWorkspaceProjectId(null);
    setCurrentWritingChapter(null);
    setRestoreGeneration((generation) => generation + 1);
    setActivePage("settings");
  }

  function handleAddSelectionToChat(input: {
    text: string;
    sourceLabel: string;
    projectId: string;
    chapterId: string;
  }) {
    const ok = agentWorkspaceRef.current?.attachTextSelection(input) ?? false;
    if (ok) {
      window.requestAnimationFrame(() => {
        agentWorkspaceRef.current?.focusInput();
      });
    }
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
    setLastWritingWorkspaceProjectId((prev) =>
      prev === deletedProjectId ? null : prev,
    );
    setLastKnowledgeWorkspaceProjectId((prev) =>
      prev === deletedProjectId ? null : prev,
    );
    setCurrentWritingChapter((prev) =>
      prev?.projectId === deletedProjectId ? null : prev,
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
    setLastWritingWorkspaceProjectId((prev) =>
      prev === failedProjectId ? null : prev,
    );
    setLastKnowledgeWorkspaceProjectId((prev) =>
      prev === failedProjectId ? null : prev,
    );
  }

  /** Writing: remember open project; null = intentional leave to list. */
  function rememberWritingWorkspaceProjectId(projectId: string | null) {
    setLastWritingWorkspaceProjectId(projectId);
  }

  /** Knowledge: remember open project; null = intentional leave to list. */
  function rememberKnowledgeWorkspaceProjectId(projectId: string | null) {
    setLastKnowledgeWorkspaceProjectId(projectId);
  }

  /**
   * Legacy Home/Writing "Ask Agent" card affordance — binding UI removed;
   * Agent is always global multi-session. Kept as no-op sync for route facts.
   */
  function bindAgentProjectOnly(projectId: string) {
    setProjectContext((prev) => bindAgentProjectId(prev, projectId));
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
    setLastKnowledgeWorkspaceProjectId(projectId);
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
    setLastWritingWorkspaceProjectId(projectId);
    setActivePage("writing");
    return true;
  }

  /** Open Writing workspace for a project (no specific chapter deep link). */
  async function openWritingProject(projectId: string): Promise<boolean> {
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
    consumeWritingDeepLink();
    setWritingDeepLinkState(null);
    setLastWritingWorkspaceProjectId(projectId);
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
            restoreGeneration={restoreGeneration}
            currentWritingChapter={currentWritingChapter}
            onOpenWritingProject={openWritingProject}
            onOpenChapter={openWritingChapter}
            onOpenKnowledgeEntry={openKnowledgeEntry}
          />
        }
      >
        {renderPage(activePage, {
          knowledgeDeepLink,
          writingDeepLink,
          lastWritingWorkspaceProjectId,
          lastKnowledgeWorkspaceProjectId,
          onKnowledgeDeepLinkConsumed: handleKnowledgeDeepLinkConsumed,
          onWritingDeepLinkConsumed: handleWritingDeepLinkConsumed,
          onOpenKnowledgeEntry: openKnowledgeEntry,
          onOpenWritingChapter: openWritingChapter,
          onBindProjectToAgent: bindAgentProjectOnly,
          onWorkspaceProjectIdChange: reportRouteWorkspaceProjectId,
          onRememberWritingWorkspaceProjectId:
            rememberWritingWorkspaceProjectId,
          onRememberKnowledgeWorkspaceProjectId:
            rememberKnowledgeWorkspaceProjectId,
          onWritingChapterChange: setCurrentWritingChapter,
          onAddSelectionToChat: handleAddSelectionToChat,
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
  lastWritingWorkspaceProjectId: string | null;
  lastKnowledgeWorkspaceProjectId: string | null;
  onKnowledgeDeepLinkConsumed: () => void;
  onWritingDeepLinkConsumed: () => void;
  onOpenKnowledgeEntry: (projectId: string, entryId: string) => Promise<boolean>;
  onOpenWritingChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  onBindProjectToAgent: (projectId: string) => void;
  onWorkspaceProjectIdChange: (projectId: string | null) => void;
  onRememberWritingWorkspaceProjectId: (projectId: string | null) => void;
  onRememberKnowledgeWorkspaceProjectId: (projectId: string | null) => void;
  onWritingChapterChange: (chapter: AgentChapterAttach | null) => void;
  onAddSelectionToChat: (input: {
    text: string;
    sourceLabel: string;
    projectId: string;
    chapterId: string;
  }) => void;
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
          restoreProjectId={callbacks.lastWritingWorkspaceProjectId}
          onDeepLinkConsumed={callbacks.onWritingDeepLinkConsumed}
          onWorkspaceProjectIdChange={callbacks.onWorkspaceProjectIdChange}
          onRememberWorkspaceProjectId={
            callbacks.onRememberWritingWorkspaceProjectId
          }
          onBindProjectToAgent={callbacks.onBindProjectToAgent}
          onWritingChapterChange={callbacks.onWritingChapterChange}
          onAddSelectionToChat={callbacks.onAddSelectionToChat}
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
          restoreProjectId={callbacks.lastKnowledgeWorkspaceProjectId}
          onDeepLinkConsumed={callbacks.onKnowledgeDeepLinkConsumed}
          onWorkspaceProjectIdChange={callbacks.onWorkspaceProjectIdChange}
          onRememberWorkspaceProjectId={
            callbacks.onRememberKnowledgeWorkspaceProjectId
          }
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
