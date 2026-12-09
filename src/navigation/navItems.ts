import type { NavItem } from "./types";

export const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "home",
    label: "Home",
    description: "Workspace overview",
  },
  {
    id: "writing",
    label: "Writing",
    description: "Projects, volumes, and chapters",
  },
  {
    id: "knowledge",
    label: "Knowledge",
    description: "Characters, places, and lore",
  },
  {
    id: "settings",
    label: "Settings",
    description: "Appearance, editor, and data",
  },
] as const;

export function getNavItem(page: NavItem["id"]): NavItem {
  const item = NAV_ITEMS.find((entry) => entry.id === page);
  if (!item) {
    throw new Error(`Unknown page: ${page}`);
  }
  return item;
}
