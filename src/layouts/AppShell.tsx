import type { ReactNode } from "react";
import { Header } from "../components/header/Header";
import { Sidebar } from "../components/sidebar/Sidebar";
import { getNavItem } from "../navigation/navItems";
import type { AppPage } from "../navigation/types";

type AppShellProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  children: ReactNode;
};

export function AppShell({ activePage, onNavigate, children }: AppShellProps) {
  const item = getNavItem(activePage);

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={onNavigate} />
      <div className="app-shell__main">
        <Header item={item} />
        <main className="app-shell__content">{children}</main>
      </div>
    </div>
  );
}
