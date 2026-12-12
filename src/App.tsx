import { useEffect, useRef, useState } from "react";
import { ProjectAskAiDialog } from "./features/ai/ProjectAskAiDialog";
import {
  exclusiveHeaderDialogState,
  isProjectWorkspaceActionAvailable,
} from "./features/ai/projectAskAi";
import {
  ProjectSearchDialog,
  type ProjectSearchDialogHandle,
} from "./features/search/ProjectSearchDialog";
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
import type { SearchHit } from "./services/search";

export function App() {
  const [activePage, setActivePage] = useState<AppPage>("home");
  const [navigating, setNavigating] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [knowledgeDeepLink, setKnowledgeDeepLinkState] =
    useState<KnowledgeDeepLink | null>(null);
  const [writingDeepLink, setWritingDeepLinkState] =
    useState<WritingDeepLink | null>(null);
  const [workspaceProjectId, setWorkspaceProjectId] = useState<string | null>(
    null,
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [askAiOpen, setAskAiOpen] = useState(false);
  const searchDialogRef = useRef<ProjectSearchDialogHandle>(null);
  const searchAvailableRef = useRef(false);
  const searchOpenRef = useRef(false);
  const askAiOpenRef = useRef(false);

  useEffect(() => installAppCloseGuard(), []);
  useEffect(() => installWorkspaceSaveShortcut(), []);

  useEffect(() => {
    setSearchOpen(false);
    setAskAiOpen(false);
  }, [workspaceProjectId, activePage]);

  function clearDeepLinks() {
    consumeKnowledgeDeepLink();
    setKnowledgeDeepLinkState(null);
    consumeWritingDeepLink();
    setWritingDeepLinkState(null);
  }

  function handleRestoreSucceeded() {
    clearDeepLinks();
    setWorkspaceProjectId(null);
    setSearchOpen(false);
    setAskAiOpen(false);
    setActivePage("settings");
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
    const ok =
      hit.kind === "chapter"
        ? await openWritingChapter(hit.project_id, hit.id)
        : await openKnowledgeEntry(hit.project_id, hit.id);
    if (ok) {
      setSearchOpen(false);
    }
  }

  const searchAvailable = isProjectWorkspaceActionAvailable(
    activePage,
    workspaceProjectId,
  );
  const askAiAvailable = searchAvailable;
  searchAvailableRef.current = searchAvailable;
  searchOpenRef.current = searchOpen;
  askAiOpenRef.current = askAiOpen;

  function openSearchDialog() {
    if (!searchAvailableRef.current) {
      return;
    }
    const next = exclusiveHeaderDialogState("search");
    setSearchOpen(next.searchOpen);
    setAskAiOpen(next.askAiOpen);
  }

  useEffect(() => {
    return installWorkspaceSearchShortcut(() => ({
      searchAvailable: searchAvailableRef.current,
      searchOpen: searchOpenRef.current,
      askAiOpen: askAiOpenRef.current,
      openSearch: openSearchDialog,
      focusSearchInput: () => {
        searchDialogRef.current?.focusQuery();
      },
    }));
  }, []);

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={(page) => void handleNavigate(page)}
        navigationLocked={restoreBusy}
        searchAvailable={searchAvailable}
        onOpenSearch={openSearchDialog}
        askAiAvailable={askAiAvailable}
        onOpenAskAi={() => {
          if (!askAiAvailable) {
            return;
          }
          const next = exclusiveHeaderDialogState("askAi");
          setSearchOpen(next.searchOpen);
          setAskAiOpen(next.askAiOpen);
        }}
      >
        {renderPage(activePage, {
          knowledgeDeepLink,
          writingDeepLink,
          onKnowledgeDeepLinkConsumed: handleKnowledgeDeepLinkConsumed,
          onWritingDeepLinkConsumed: handleWritingDeepLinkConsumed,
          onOpenKnowledgeEntry: openKnowledgeEntry,
          onOpenWritingChapter: openWritingChapter,
          onWorkspaceProjectIdChange: setWorkspaceProjectId,
          onRestoreSucceeded: handleRestoreSucceeded,
          onRestoreBusyChange: setRestoreBusy,
        })}
      </AppShell>
      {searchOpen && workspaceProjectId ? (
        <ProjectSearchDialog
          ref={searchDialogRef}
          projectId={workspaceProjectId}
          onClose={() => setSearchOpen(false)}
          onSelect={(hit) => void handleSearchSelect(hit)}
        />
      ) : null}
      {askAiOpen && workspaceProjectId ? (
        <ProjectAskAiDialog
          projectId={workspaceProjectId}
          onClose={() => setAskAiOpen(false)}
          onOpenChapter={openWritingChapter}
          onOpenKnowledgeEntry={openKnowledgeEntry}
        />
      ) : null}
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
  onWorkspaceProjectIdChange: (projectId: string | null) => void;
  onRestoreSucceeded: () => void;
  onRestoreBusyChange: (busy: boolean) => void;
};

function renderPage(page: AppPage, callbacks: PageCallbacks) {
  switch (page) {
    case "home":
      return <HomePage />;
    case "writing":
      return (
        <WritingPage
          deepLink={callbacks.writingDeepLink}
          onDeepLinkConsumed={callbacks.onWritingDeepLinkConsumed}
          onWorkspaceProjectIdChange={callbacks.onWorkspaceProjectIdChange}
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
