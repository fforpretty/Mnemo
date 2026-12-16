import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import {
  getAgentPanelExpanded,
  setAndPersistAgentPanelExpanded,
  subscribeAgentPanelExpanded,
} from "../features/agent/agentPanelStore";
import { useT } from "../i18n";
import {
  getSidebarExpanded,
  setAndPersistSidebarExpanded,
  subscribeSidebarExpanded,
} from "../preferences/sidebarExpandedStore";

/**
 * App-shell rail toggles — same pattern as Writing outline/properties:
 * icon buttons with aria-pressed + is-active when the rail is open.
 * Spatial order in immersive toolbars: nav · …workspace… · agent.
 */

export function ShellNavToggle() {
  const t = useT();
  const [expanded, setExpanded] = useState(() => getSidebarExpanded());

  useEffect(() => subscribeSidebarExpanded(setExpanded), []);

  return (
    <button
      type="button"
      className={
        expanded
          ? "icon-button shell-panel-toggle is-active"
          : "icon-button shell-panel-toggle"
      }
      aria-pressed={expanded}
      aria-label={expanded ? t("nav.collapse") : t("nav.expand")}
      title={expanded ? t("nav.collapse") : t("nav.expand")}
      onClick={() => setAndPersistSidebarExpanded(!expanded)}
    >
      <Icon name="sidebar" size={16} />
    </button>
  );
}

export function ShellAgentToggle() {
  const t = useT();
  const [expanded, setExpanded] = useState(() => getAgentPanelExpanded());

  useEffect(() => subscribeAgentPanelExpanded(setExpanded), []);

  return (
    <button
      type="button"
      className={
        expanded
          ? "icon-button shell-panel-toggle is-active"
          : "icon-button shell-panel-toggle"
      }
      aria-pressed={expanded}
      aria-label={
        expanded ? t("agent.workspace.collapse") : t("header.agent.expand")
      }
      title={
        expanded ? t("agent.workspace.collapse") : t("header.agent.expand")
      }
      onClick={() => setAndPersistAgentPanelExpanded(!expanded)}
    >
      <Icon name="sparkles" size={16} />
    </button>
  );
}

/** Paired nav + agent toggles for page headers (Home / Settings). */
export function ShellPanelToggles() {
  const t = useT();

  return (
    <div
      className="shell-panel-toggles"
      role="group"
      aria-label={t("shell.panels.aria")}
    >
      <ShellNavToggle />
      <ShellAgentToggle />
    </div>
  );
}
