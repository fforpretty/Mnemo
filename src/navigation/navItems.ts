import { t, type Locale, type MessageKey } from "../i18n";
import type { AppPage, NavItem } from "./types";

type NavItemDef = {
  id: AppPage;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
};

export const NAV_ITEM_DEFS: readonly NavItemDef[] = [
  {
    id: "home",
    labelKey: "nav.home",
    descriptionKey: "nav.home.description",
  },
  {
    id: "writing",
    labelKey: "nav.writing",
    descriptionKey: "nav.writing.description",
  },
  {
    id: "knowledge",
    labelKey: "nav.knowledge",
    descriptionKey: "nav.knowledge.description",
  },
  {
    id: "settings",
    labelKey: "nav.settings",
    descriptionKey: "nav.settings.description",
  },
] as const;

export function localizedNavItems(locale: Locale): NavItem[] {
  return NAV_ITEM_DEFS.map((def) => ({
    id: def.id,
    label: t(def.labelKey, locale),
    description: t(def.descriptionKey, locale),
  }));
}

export function getNavItem(page: AppPage, locale: Locale): NavItem {
  const def = NAV_ITEM_DEFS.find((entry) => entry.id === page);
  if (!def) {
    throw new Error(`Unknown page: ${page}`);
  }
  return {
    id: def.id,
    label: t(def.labelKey, locale),
    description: t(def.descriptionKey, locale),
  };
}
