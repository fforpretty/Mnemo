import type { AppPage } from "../navigation/types";

const GLOBAL_AGENT_PAGES: ReadonlySet<AppPage> = new Set([
  "home",
  "writing",
  "knowledge",
  "settings",
]);

/**
 * Global Agent mounts for every main App page.
 */
export function isGlobalAgentPage(page: AppPage): boolean {
  return GLOBAL_AGENT_PAGES.has(page);
}

/** Shell grid classes from sidebar + Agent expand state. */
export function appShellRootClass(options: {
  agentExpanded: boolean;
  sidebarExpanded: boolean;
}): string {
  const classes = ["app-shell"];
  if (options.agentExpanded) {
    classes.push("app-shell--agent-expanded");
  } else {
    classes.push("app-shell--agent-collapsed");
  }
  if (!options.sidebarExpanded) {
    classes.push("app-shell--sidebar-collapsed");
  }
  return classes.join(" ");
}

/** Agent column classes; collapsed keeps the node mounted for state. */
export function agentColumnClassName(agentExpanded: boolean): string {
  return agentExpanded
    ? "app-shell__agent"
    : "app-shell__agent app-shell__agent--collapsed";
}
