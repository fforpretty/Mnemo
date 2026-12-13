import type { ReactNode } from "react";
import { Header } from "../components/header/Header";
import { Sidebar } from "../components/sidebar/Sidebar";
import { useLocale } from "../i18n";
import { getNavItem } from "../navigation/navItems";
import type { AppPage } from "../navigation/types";
import { agentColumnClassName, appShellRootClass } from "./appShellAgent";

type AppShellProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  navigationLocked?: boolean;
  /** Always-mounted Global Agent panel. */
  agentPanel: ReactNode;
  children: ReactNode;
};

export function AppShell({
  activePage,
  onNavigate,
  navigationLocked = false,
  agentPanel,
  children,
}: AppShellProps) {
  const { locale } = useLocale();
  const item = getNavItem(activePage, locale);

  return (
    <div className={appShellRootClass()}>
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        navigationLocked={navigationLocked}
      />
      <div className="app-shell__main">
        <Header item={item} />
        <main className="app-shell__content">{children}</main>
      </div>
      <div className={agentColumnClassName()}>{agentPanel}</div>
    </div>
  );
}
