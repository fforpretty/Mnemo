import { useEffect, useState } from "react";
import { installAppCloseGuard } from "./features/writing/appCloseGuard";
import { EditorLeaveDialog } from "./features/writing/EditorLeaveDialog";
import { requestLeaveWorkspace } from "./features/writing/editorSession";
import { AppShell } from "./layouts/AppShell";
import type { AppPage } from "./navigation/types";
import { HomePage } from "./pages/HomePage";
import { KnowledgePage } from "./pages/KnowledgePage";
import { SettingsPage } from "./pages/SettingsPage";
import { WritingPage } from "./pages/WritingPage";

export function App() {
  const [activePage, setActivePage] = useState<AppPage>("home");
  const [navigating, setNavigating] = useState(false);

  useEffect(() => installAppCloseGuard(), []);

  async function handleNavigate(page: AppPage) {
    if (page === activePage || navigating) {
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
    setActivePage(page);
  }

  return (
    <>
      <AppShell activePage={activePage} onNavigate={(page) => void handleNavigate(page)}>
        {renderPage(activePage)}
      </AppShell>
      <EditorLeaveDialog />
    </>
  );
}

function renderPage(page: AppPage) {
  switch (page) {
    case "home":
      return <HomePage />;
    case "writing":
      return <WritingPage />;
    case "knowledge":
      return <KnowledgePage />;
    case "settings":
      return <SettingsPage />;
  }
}
