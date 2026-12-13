import { Icon, type IconName } from "../Icon";
import { useLocale } from "../../i18n";
import { localizedNavItems } from "../../navigation/navItems";
import type { AppPage } from "../../navigation/types";

type SidebarProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  /** When true, non-active nav targets are disabled (e.g. restore in flight). */
  navigationLocked?: boolean;
};

const NAV_ICONS: Record<AppPage, IconName> = {
  home: "home",
  writing: "writing",
  knowledge: "knowledge",
  settings: "settings",
};

export function Sidebar({
  activePage,
  onNavigate,
  navigationLocked = false,
}: SidebarProps) {
  const { locale, t } = useLocale();
  const items = localizedNavItems(locale);

  return (
    <aside className="sidebar" aria-label={t("nav.aria.primary")}>
      <div className="sidebar__brand">
        <span className="sidebar__brand-mark" aria-hidden="true">
          O
        </span>
        <div className="sidebar__brand-text">
          <span className="sidebar__brand-name">OPALUS</span>
          <span className="sidebar__brand-tag">{t("nav.writing.description")}</span>
        </div>
      </div>
      <nav className="sidebar__nav">
        {items.map((item) => {
          const isActive = item.id === activePage;
          const disabled = navigationLocked && !isActive;
          return (
            <button
              key={item.id}
              type="button"
              className={isActive ? "sidebar__link is-active" : "sidebar__link"}
              aria-current={isActive ? "page" : undefined}
              disabled={disabled}
              onClick={() => onNavigate(item.id)}
            >
              <span className="sidebar__link-indicator" aria-hidden="true" />
              <span className="sidebar__link-icon" aria-hidden="true">
                <Icon name={NAV_ICONS[item.id]} size={18} />
              </span>
              <span className="sidebar__link-label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
