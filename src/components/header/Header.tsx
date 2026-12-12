import { useT } from "../../i18n";
import type { NavItem } from "../../navigation/types";

type HeaderProps = {
  item: NavItem;
  searchAvailable?: boolean;
  onOpenSearch?: () => void;
  askAiAvailable?: boolean;
  onOpenAskAi?: () => void;
};

export function Header({
  item,
  searchAvailable = false,
  onOpenSearch,
  askAiAvailable = false,
  onOpenAskAi,
}: HeaderProps) {
  const t = useT();
  const showActions = searchAvailable || askAiAvailable;

  return (
    <header className="app-header">
      <div className="app-header__text">
        <h1 className="app-header__title">{item.label}</h1>
        <p className="app-header__description">{item.description}</p>
      </div>
      {showActions ? (
        <div className="app-header__actions">
          {searchAvailable ? (
            <button
              type="button"
              className="button--ghost button--sm"
              onClick={onOpenSearch}
            >
              {t("header.search")}
            </button>
          ) : null}
          {askAiAvailable ? (
            <button
              type="button"
              className="button--quiet button--sm"
              onClick={onOpenAskAi}
            >
              {t("header.askAi")}
            </button>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
