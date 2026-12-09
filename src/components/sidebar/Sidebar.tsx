import { NAV_ITEMS } from "../../navigation/navItems";
import type { AppPage } from "../../navigation/types";

type SidebarProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
};

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Primary">
      <div className="sidebar__brand">
        <span className="sidebar__brand-mark">M</span>
        <span className="sidebar__brand-name">Mnemo</span>
      </div>
      <nav className="sidebar__nav">
        {NAV_ITEMS.map((item) => {
          const isActive = item.id === activePage;
          return (
            <button
              key={item.id}
              type="button"
              className={isActive ? "sidebar__link is-active" : "sidebar__link"}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className="sidebar__link-label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
