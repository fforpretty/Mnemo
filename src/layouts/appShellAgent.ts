import type { AppPage } from "../navigation/types";

const GLOBAL_AGENT_PAGES: ReadonlySet<AppPage> = new Set([
  "home",
  "writing",
  "knowledge",
  "settings",
]);

/**
 * Global Agent mounts for every main App page.
 * The column is always visible (no collapse control).
 */
export function isGlobalAgentPage(page: AppPage): boolean {
  return GLOBAL_AGENT_PAGES.has(page);
}

/** Shell always includes the Agent third column. */
export function appShellRootClass(): string {
  return "app-shell app-shell--agent-expanded";
}

/** Agent column is always shown. */
export function agentColumnClassName(): string {
  return "app-shell__agent";
}
