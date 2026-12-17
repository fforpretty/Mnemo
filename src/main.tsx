import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { LocaleProvider } from "./i18n";
import { bootstrapAgentPanelPreference } from "./features/agent/agentPanelStore";
import { bootstrapAgentRelationshipsPreference } from "./preferences/agentRelationshipsStore";
import { bootstrapAutosaveDelayPreference } from "./preferences/autosaveDelayStore";
import { bootstrapAutosavePreference } from "./preferences/autosaveStore";
import { bootstrapEditorTypography } from "./preferences/editorTypographyStore";
import { bootstrapFindCaseSensitivePreference } from "./preferences/findCaseSensitiveStore";
import { bootstrapSidebarExpandedPreference } from "./preferences/sidebarExpandedStore";
import {
  applyResolvedTheme,
  bootstrapTheme,
  getThemePreference,
  resolveTheme,
  subscribeThemePreference,
} from "./preferences/themeStore";
import { scheduleRevealMainWindow } from "./window/revealMainWindow";
import "@milkdown/kit/prose/view/style/prosemirror.css";
import "@milkdown/kit/prose/tables/style/tables.css";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element #root was not found.");
}

bootstrapTheme();
bootstrapAutosavePreference();
bootstrapAutosaveDelayPreference();
bootstrapEditorTypography();
bootstrapFindCaseSensitivePreference();
bootstrapAgentRelationshipsPreference();
bootstrapSidebarExpandedPreference();
bootstrapAgentPanelPreference();

const media =
  typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

function syncSystemTheme(): void {
  if (getThemePreference() !== "system") {
    return;
  }
  applyResolvedTheme(resolveTheme("system", media));
}

if (media) {
  const onChange = () => syncSystemTheme();
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
  } else if (typeof media.addListener === "function") {
    media.addListener(onChange);
  }
}

subscribeThemePreference((preference) => {
  applyResolvedTheme(resolveTheme(preference, media));
});

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <LocaleProvider>
      <App />
    </LocaleProvider>
  </React.StrictMode>,
);

scheduleRevealMainWindow();
