import type { ReactNode } from "react";
import { Header } from "../components/header/Header";
import { Sidebar } from "../components/sidebar/Sidebar";
import { getNavItem } from "../navigation/navItems";
import type { AppPage } from "../navigation/types";

type AppShellProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  navigationLocked?: boolean;
  searchAvailable?: boolean;
  onOpenSearch?: () => void;
  askAiAvailable?: boolean;
  onOpenAskAi?: () => void;
  children: ReactNode;
};

export function AppShell({
  activePage,
  onNavigate,
  navigationLocked = false,
  searchAvailable = false,
  onOpenSearch,
  askAiAvailable = false,
  onOpenAskAi,
  children,
}: AppShellProps) {
  const item = getNavItem(activePage);

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        navigationLocked={navigationLocked}
      />
      <div className="app-shell__main">
        <Header
          item={item}
          searchAvailable={searchAvailable}
          onOpenSearch={onOpenSearch}
          askAiAvailable={askAiAvailable}
          onOpenAskAi={onOpenAskAi}
        />
        <main className="app-shell__content">{children}</main>
      </div>
    </div>
  );
}
