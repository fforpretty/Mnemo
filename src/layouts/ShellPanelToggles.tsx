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

type ShellToggleVariant = "toolbar" | "window";

type ShellToggleProps = {
  /** `window` matches title-bar chrome; `toolbar` is the writing-style icon button. */
  variant?: ShellToggleVariant;
};

function toggleClassName(
  variant: ShellToggleVariant,
  expanded: boolean,
): string {
  if (variant === "window") {
    return expanded
      ? "window-bar__control window-bar__shell-toggle is-active"
      : "window-bar__control window-bar__shell-toggle";
  }
  return expanded
    ? "icon-button shell-panel-toggle is-active"
    : "icon-button shell-panel-toggle";
}

export function ShellNavToggle({ variant = "toolbar" }: ShellToggleProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(() => getSidebarExpanded());

  useEffect(() => subscribeSidebarExpanded(setExpanded), []);

  return (
    <button
      type="button"
      className={toggleClassName(variant, expanded)}
      aria-pressed={expanded}
      aria-label={expanded ? t("nav.collapse") : t("nav.expand")}
      title={expanded ? t("nav.collapse") : t("nav.expand")}
      onClick={() => setAndPersistSidebarExpanded(!expanded)}
    >
      <Icon name="sidebar" size={variant === "window" ? 14 : 16} />
    </button>
  );
}

export function ShellAgentToggle({ variant = "toolbar" }: ShellToggleProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(() => getAgentPanelExpanded());

  useEffect(() => subscribeAgentPanelExpanded(setExpanded), []);

  return (
    <button
      type="button"
      className={toggleClassName(variant, expanded)}
      aria-pressed={expanded}
      aria-label={
        expanded ? t("agent.workspace.collapse") : t("header.agent.expand")
      }
      title={
        expanded ? t("agent.workspace.collapse") : t("header.agent.expand")
      }
      onClick={() => setAndPersistAgentPanelExpanded(!expanded)}
    >
      <Icon name="sparkles" size={variant === "window" ? 14 : 16} />
    </button>
  );
}

/** Paired nav + agent toggles (title bar or toolbar). */
export function ShellPanelToggles({
  variant = "toolbar",
}: {
  variant?: ShellToggleVariant;
}) {
  const t = useT();

  return (
    <div
      className={
        variant === "window"
          ? "window-bar__shell-toggles"
          : "shell-panel-toggles"
      }
      role="group"
      aria-label={t("shell.panels.aria")}
    >
      <ShellNavToggle variant={variant} />
      <ShellAgentToggle variant={variant} />
    </div>
  );
}
