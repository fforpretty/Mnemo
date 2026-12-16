import type { NavItem } from "../../navigation/types";
import { ShellPanelToggles } from "../../layouts/ShellPanelToggles";

type HeaderProps = {
  item: NavItem;
};

export function Header({ item }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header__text">
        <h1 className="app-header__title">{item.label}</h1>
        <p className="app-header__description">{item.description}</p>
      </div>
      <div className="app-header__actions">
        <ShellPanelToggles />
      </div>
    </header>
  );
}
