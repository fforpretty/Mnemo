import { useState } from "react";
import { AppShell } from "./layouts/AppShell";
import type { AppPage } from "./navigation/types";
import { HomePage } from "./pages/HomePage";
import { KnowledgePage } from "./pages/KnowledgePage";
import { SettingsPage } from "./pages/SettingsPage";
import { WritingPage } from "./pages/WritingPage";

export function App() {
  const [activePage, setActivePage] = useState<AppPage>("home");

  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
      {renderPage(activePage)}
    </AppShell>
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
