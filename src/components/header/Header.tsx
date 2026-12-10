import type { NavItem } from "../../navigation/types";

type HeaderProps = {
  item: NavItem;
  searchAvailable?: boolean;
  onOpenSearch?: () => void;
};

export function Header({
  item,
  searchAvailable = false,
  onOpenSearch,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header__text">
        <h1 className="app-header__title">{item.label}</h1>
        <p className="app-header__description">{item.description}</p>
      </div>
      {searchAvailable ? (
        <div className="app-header__actions">
          <button type="button" onClick={onOpenSearch}>
            Search
          </button>
        </div>
      ) : null}
    </header>
  );
}
