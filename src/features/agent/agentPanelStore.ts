/**
 * Layout preference for the AppShell docked Agent Workspace (ADR-028).
 * Conversation / search ephemeral state lives in AgentWorkspace (memory only).
 */

export const AGENT_PANEL_STORAGE_KEY = "opalus.agent.panelExpanded";

/** Fixed width when the panel is expanded (px). */
export const AGENT_PANEL_WIDTH_PX = 300;

let agentPanelExpanded = true;
const listeners = new Set<(expanded: boolean) => void>();

export function getAgentPanelExpanded(): boolean {
  return agentPanelExpanded;
}

export function setAgentPanelExpandedState(expanded: boolean): void {
  if (agentPanelExpanded === expanded) {
    return;
  }
  agentPanelExpanded = expanded;
  for (const listener of listeners) {
    listener(expanded);
  }
}

export function subscribeAgentPanelExpanded(
  listener: (expanded: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Minimum viewport width at which the Agent panel defaults to expanded
 * when the user has no stored preference.
 *
 * Derived from AppShell sidebar + WritingSplitLayout minimums + agent width:
 * 216 (nav) + 200 (tree) + 280 (editor) + 240 (properties) + 300 (agent) = 1236.
 * Tunable after GUI acceptance — not a marketing breakpoint.
 */
export const AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX =
  216 + 200 + 280 + 240 + AGENT_PANEL_WIDTH_PX;

export function readStoredAgentPanelExpanded(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(AGENT_PANEL_STORAGE_KEY);
    if (raw === "1" || raw === "true") {
      return true;
    }
    if (raw === "0" || raw === "false") {
      return false;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredAgentPanelExpanded(
  expanded: boolean,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(AGENT_PANEL_STORAGE_KEY, expanded ? "1" : "0");
  } catch {
    // ignore
  }
}

export function defaultAgentPanelExpandedForViewport(
  viewportWidth: number,
): boolean {
  return viewportWidth >= AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX;
}

/** Resolve initial expanded flag: stored preference wins, else viewport default. */
export function resolveInitialAgentPanelExpanded(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
  viewportWidth: number = typeof window !== "undefined"
    ? window.innerWidth
    : 960,
): boolean {
  const stored = readStoredAgentPanelExpanded(storage);
  if (stored !== null) {
    return stored;
  }
  return defaultAgentPanelExpandedForViewport(viewportWidth);
}

export function setAndPersistAgentPanelExpanded(expanded: boolean): void {
  writeStoredAgentPanelExpanded(expanded);
  setAgentPanelExpandedState(expanded);
}

export function bootstrapAgentPanelPreference(
  viewportWidth: number = typeof window !== "undefined"
    ? window.innerWidth
    : 960,
): boolean {
  const expanded = resolveInitialAgentPanelExpanded(undefined, viewportWidth);
  setAgentPanelExpandedState(expanded);
  return expanded;
}
