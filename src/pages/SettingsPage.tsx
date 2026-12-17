import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon, type IconName } from "../components/Icon";
import { Switch } from "../components/Switch";
import {
  getAgentPanelExpanded,
  setAndPersistAgentPanelExpanded,
  subscribeAgentPanelExpanded,
} from "../features/agent/agentPanelStore";
import { useLocale, useT, type MessageKey } from "../i18n";
import {
  getAgentAllowRelationshipWrites,
  setAndPersistAgentAllowRelationshipWrites,
  subscribeAgentAllowRelationshipWrites,
} from "../preferences/agentRelationshipsStore";
import {
  AUTOSAVE_DELAY_PRESETS_MS,
  getAutosaveDelayMs,
  isAutosaveDelayMs,
  setAndPersistAutosaveDelayMs,
  subscribeAutosaveDelayMs,
  type AutosaveDelayMs,
} from "../preferences/autosaveDelayStore";
import {
  getAutosaveEnabled,
  setAndPersistAutosaveEnabled,
  subscribeAutosaveEnabled,
} from "../preferences/autosaveStore";
import {
  getEditorFontScale,
  getEditorLineHeight,
  isEditorFontScale,
  isEditorLineHeight,
  setAndPersistEditorFontScale,
  setAndPersistEditorLineHeight,
  subscribeEditorFontScale,
  subscribeEditorLineHeight,
  type EditorFontScale,
  type EditorLineHeight,
} from "../preferences/editorTypographyStore";
import {
  getFindCaseSensitive,
  setAndPersistFindCaseSensitive,
  subscribeFindCaseSensitive,
} from "../preferences/findCaseSensitiveStore";
import {
  getThemePreference,
  setAndPersistThemePreference,
  subscribeThemePreference,
  type ThemePreference,
} from "../preferences/themeStore";
import {
  KNOWLEDGE_DETAIL_OPEN_KEY,
  KNOWLEDGE_ENTRIES_OPEN_KEY,
  KNOWLEDGE_FILTERS_OPEN_KEY,
  KNOWLEDGE_GRAPH_OPEN_KEY,
  WRITING_OUTLINE_OPEN_KEY,
  WRITING_PROPERTIES_OPEN_KEY,
  readWorkspacePaneDefaults,
  resetWorkspaceLayout,
  setAndPersistWorkspacePaneFlag,
  subscribeWorkspaceLayoutChanged,
  type WorkspacePaneDefaults,
} from "../preferences/workspaceLayoutStore";
import { backupDatabase } from "../services/backup";
import {
  getAppDataInfo,
  openAppDataDir,
  type AppDataInfo,
} from "../services/appData";
import { restoreDatabase } from "../services/restore";
import type { RestoreReport } from "../types/commands";
import { AiProviderSettingsSection } from "./AiProviderSettingsSection";
import {
  defaultBackupFileName,
  formatDataOpError,
  formatRestoreSuccess,
  restoreConfirmMessage,
  type DataOpKind,
} from "./settingsDataOps";
import {
  applyLanguageSelection,
  LANGUAGE_OPTIONS,
} from "./settingsLanguage";

type DataOpStatus =
  | { kind: "idle" }
  | { kind: "loading"; action: "backup" | "restore" }
  | { kind: "ok"; action: "backup" }
  | { kind: "ok"; action: "restore"; report: RestoreReport }
  | { kind: "error"; op: DataOpKind; error: unknown };

type PathsStatus =
  | { kind: "loading" }
  | { kind: "ready"; info: AppDataInfo }
  | { kind: "error" };

const AUTOSAVE_DELAY_LABEL_KEYS: Record<AutosaveDelayMs, MessageKey> = {
  1000: "settings.editor.autosaveDelay.1s",
  2000: "settings.editor.autosaveDelay.2s",
  5000: "settings.editor.autosaveDelay.5s",
  10000: "settings.editor.autosaveDelay.10s",
};

type SettingsSectionId =
  | "general"
  | "editor"
  | "workspace"
  | "ai"
  | "data"
  | "about";

export type SettingsPageProps = {
  onRestoreSucceeded: () => void;
  onRestoreBusyChange: (busy: boolean) => void;
};

export function SettingsPage({
  onRestoreSucceeded,
  onRestoreBusyChange,
}: SettingsPageProps) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const [section, setSection] = useState<SettingsSectionId>("general");
  const [theme, setTheme] = useState<ThemePreference>(() => getThemePreference());
  const [autosaveEnabled, setAutosaveEnabled] = useState(() =>
    getAutosaveEnabled(),
  );
  const [autosaveDelayMs, setAutosaveDelayMs] = useState(() =>
    getAutosaveDelayMs(),
  );
  const [fontScale, setFontScale] = useState<EditorFontScale>(() =>
    getEditorFontScale(),
  );
  const [lineHeight, setLineHeight] = useState<EditorLineHeight>(() =>
    getEditorLineHeight(),
  );
  const [findCaseSensitive, setFindCaseSensitive] = useState(() =>
    getFindCaseSensitive(),
  );
  const [paneDefaults, setPaneDefaults] = useState<WorkspacePaneDefaults>(() =>
    readWorkspacePaneDefaults(),
  );
  const [layoutResetFlash, setLayoutResetFlash] = useState(false);
  const [agentPanelExpanded, setAgentPanelExpanded] = useState(() =>
    getAgentPanelExpanded(),
  );
  const [allowRelationshipWrites, setAllowRelationshipWrites] = useState(() =>
    getAgentAllowRelationshipWrites(),
  );
  const [dataOp, setDataOp] = useState<DataOpStatus>({ kind: "idle" });
  const [restoreConfirmPath, setRestoreConfirmPath] = useState<string | null>(
    null,
  );
  const [pathsStatus, setPathsStatus] = useState<PathsStatus>({
    kind: "loading",
  });
  const [openFolderBusy, setOpenFolderBusy] = useState(false);
  const [openFolderError, setOpenFolderError] = useState(false);
  const dataBusyRef = useRef(false);
  const autosaveSwitchId = useId();
  const autosaveHintId = useId();
  const findCaseSwitchId = useId();
  const findCaseHintId = useId();
  const agentPanelSwitchId = useId();
  const agentPanelHintId = useId();
  const relWritesSwitchId = useId();
  const relWritesHintId = useId();

  useEffect(() => {
    return subscribeThemePreference(setTheme);
  }, []);

  useEffect(() => {
    return subscribeAutosaveEnabled(setAutosaveEnabled);
  }, []);

  useEffect(() => {
    return subscribeAutosaveDelayMs(setAutosaveDelayMs);
  }, []);

  useEffect(() => {
    return subscribeEditorFontScale(setFontScale);
  }, []);

  useEffect(() => {
    return subscribeEditorLineHeight(setLineHeight);
  }, []);

  useEffect(() => {
    return subscribeFindCaseSensitive(setFindCaseSensitive);
  }, []);

  useEffect(() => {
    return subscribeAgentPanelExpanded(setAgentPanelExpanded);
  }, []);

  useEffect(() => {
    return subscribeAgentAllowRelationshipWrites(setAllowRelationshipWrites);
  }, []);

  useEffect(() => {
    return subscribeWorkspaceLayoutChanged(() => {
      setPaneDefaults(readWorkspacePaneDefaults());
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getAppDataInfo()
      .then((info) => {
        if (!cancelled) {
          setPathsStatus({ kind: "ready", info });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPathsStatus({ kind: "error" });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function sqliteFilter() {
    return {
      name: t("settings.data.sqliteFilter"),
      extensions: ["sqlite", "db"],
    };
  }

  async function runBackup() {
    if (dataBusyRef.current) {
      return;
    }
    dataBusyRef.current = true;
    setDataOp({ kind: "loading", action: "backup" });
    try {
      const path = await save({
        title: t("settings.data.backupDialogTitle"),
        filters: [sqliteFilter()],
        defaultPath: defaultBackupFileName(),
      });
      if (path === null) {
        setDataOp({ kind: "idle" });
        return;
      }
      await backupDatabase(path);
      setDataOp({ kind: "ok", action: "backup" });
    } catch (error) {
      setDataOp({ kind: "error", op: "backup", error });
    } finally {
      dataBusyRef.current = false;
    }
  }

  async function runRestore() {
    if (dataBusyRef.current || restoreConfirmPath != null) {
      return;
    }
    try {
      const selected = await open({
        title: t("settings.data.restoreDialogTitle"),
        multiple: false,
        directory: false,
        filters: [sqliteFilter()],
      });
      if (selected === null) {
        return;
      }
      const path =
        typeof selected === "string" ? selected : (selected[0] ?? null);
      if (path === null) {
        return;
      }
      setRestoreConfirmPath(path);
    } catch (error) {
      setDataOp({ kind: "error", op: "restore", error });
    }
  }

  async function confirmRestore() {
    if (restoreConfirmPath == null || dataBusyRef.current) {
      return;
    }
    const path = restoreConfirmPath;
    dataBusyRef.current = true;
    setDataOp({ kind: "loading", action: "restore" });
    onRestoreBusyChange(true);
    try {
      const report = await restoreDatabase(path);
      setRestoreConfirmPath(null);
      onRestoreSucceeded();
      setDataOp({ kind: "ok", action: "restore", report });
    } catch (error) {
      setDataOp({ kind: "error", op: "restore", error });
    } finally {
      dataBusyRef.current = false;
      onRestoreBusyChange(false);
    }
  }

  async function handleOpenDataFolder() {
    if (openFolderBusy) {
      return;
    }
    setOpenFolderBusy(true);
    setOpenFolderError(false);
    try {
      await openAppDataDir();
    } catch {
      setOpenFolderError(true);
    } finally {
      setOpenFolderBusy(false);
    }
  }

  function handleLanguageChange(next: string) {
    applyLanguageSelection(locale, next, setLocale);
  }

  function updatePaneDefault(
    key: string,
    field: keyof WorkspacePaneDefaults,
    value: boolean,
  ) {
    setAndPersistWorkspacePaneFlag(key, value);
    setPaneDefaults((prev) => ({ ...prev, [field]: value }));
  }

  function handleResetWorkspaceLayout() {
    const next = resetWorkspaceLayout();
    setPaneDefaults(next);
    setLayoutResetFlash(true);
    window.setTimeout(() => setLayoutResetFlash(false), 2500);
  }

  const dataBusy = dataOp.kind === "loading";
  const pathsInfo = pathsStatus.kind === "ready" ? pathsStatus.info : null;

  const navItems: {
    id: SettingsSectionId;
    icon: IconName;
    labelKey: MessageKey;
  }[] = [
    { id: "general", icon: "appearance", labelKey: "settings.nav.general" },
    { id: "editor", icon: "editor", labelKey: "settings.nav.editor" },
    { id: "workspace", icon: "panel", labelKey: "settings.nav.workspace" },
    { id: "ai", icon: "sparkles", labelKey: "settings.nav.ai" },
    { id: "data", icon: "database", labelKey: "settings.nav.data" },
    { id: "about", icon: "info", labelKey: "settings.nav.about" },
  ];

  return (
    <div className="page-stack settings-page">
      <div className="settings-shell">
        <nav className="settings-nav" aria-label={t("settings.nav.aria")}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                section === item.id
                  ? "settings-nav__item is-active"
                  : "settings-nav__item"
              }
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => setSection(item.id)}
            >
              <Icon name={item.icon} size={16} />
              <span>{t(item.labelKey)}</span>
            </button>
          ))}
        </nav>

        <div className="settings-main">
          {section === "general" ? (
            <SettingsPanel
              title={t("settings.general.title")}
              description={t("settings.general.description")}
            >
              <div className="settings-stack">
                <SettingsSelectRow label={t("settings.appearance.theme")}>
                  <select
                    value={theme}
                    aria-label={t("settings.appearance.theme")}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (
                        next === "light" ||
                        next === "dark" ||
                        next === "system"
                      ) {
                        setAndPersistThemePreference(next);
                      }
                    }}
                  >
                    <option value="light">
                      {t("settings.appearance.theme.light")}
                    </option>
                    <option value="dark">
                      {t("settings.appearance.theme.dark")}
                    </option>
                    <option value="system">
                      {t("settings.appearance.theme.system")}
                    </option>
                  </select>
                </SettingsSelectRow>
                <SettingsSelectRow label={t("settings.language.label")}>
                  <select
                    value={locale}
                    aria-label={t("settings.language.aria")}
                    onChange={(event) =>
                      handleLanguageChange(event.target.value)
                    }
                  >
                    {LANGUAGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </SettingsSelectRow>
              </div>
            </SettingsPanel>
          ) : null}

          {section === "editor" ? (
            <SettingsPanel
              title={t("settings.editor.title")}
              description={t("settings.editor.description")}
            >
              <p className="settings-note">{t("settings.editor.note")}</p>
              <div className="settings-stack">
                <SettingsToggleRow
                  id={autosaveSwitchId}
                  label={t("settings.editor.autosaveEnabled")}
                  hint={t("settings.editor.autosaveHint")}
                  hintId={autosaveHintId}
                  checked={autosaveEnabled}
                  onCheckedChange={setAndPersistAutosaveEnabled}
                />
                <SettingsSelectRow
                  label={t("settings.editor.autosaveDelay")}
                  hint={t("settings.editor.autosaveDelayHint")}
                >
                  <select
                    value={String(autosaveDelayMs)}
                    disabled={!autosaveEnabled}
                    aria-label={t("settings.editor.autosaveDelay")}
                    onChange={(event) => {
                      const parsed = Number(event.target.value);
                      if (isAutosaveDelayMs(parsed)) {
                        setAndPersistAutosaveDelayMs(parsed);
                      }
                    }}
                  >
                    {AUTOSAVE_DELAY_PRESETS_MS.map((ms) => (
                      <option key={ms} value={String(ms)}>
                        {t(AUTOSAVE_DELAY_LABEL_KEYS[ms])}
                      </option>
                    ))}
                  </select>
                </SettingsSelectRow>
                <SettingsSelectRow label={t("settings.editor.fontScale")}>
                  <select
                    value={fontScale}
                    aria-label={t("settings.editor.fontScale")}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isEditorFontScale(next)) {
                        setAndPersistEditorFontScale(next);
                      }
                    }}
                  >
                    <option value="sm">
                      {t("settings.editor.fontScale.sm")}
                    </option>
                    <option value="md">
                      {t("settings.editor.fontScale.md")}
                    </option>
                    <option value="lg">
                      {t("settings.editor.fontScale.lg")}
                    </option>
                  </select>
                </SettingsSelectRow>
                <SettingsSelectRow label={t("settings.editor.lineHeight")}>
                  <select
                    value={lineHeight}
                    aria-label={t("settings.editor.lineHeight")}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isEditorLineHeight(next)) {
                        setAndPersistEditorLineHeight(next);
                      }
                    }}
                  >
                    <option value="compact">
                      {t("settings.editor.lineHeight.compact")}
                    </option>
                    <option value="comfortable">
                      {t("settings.editor.lineHeight.comfortable")}
                    </option>
                  </select>
                </SettingsSelectRow>
                <SettingsToggleRow
                  id={findCaseSwitchId}
                  label={t("settings.editor.findCaseSensitive")}
                  hint={t("settings.editor.findCaseSensitiveHint")}
                  hintId={findCaseHintId}
                  checked={findCaseSensitive}
                  onCheckedChange={setAndPersistFindCaseSensitive}
                />
              </div>
            </SettingsPanel>
          ) : null}

          {section === "workspace" ? (
            <SettingsPanel
              title={t("settings.workspace.title")}
              description={t("settings.workspace.description")}
            >
              <p className="settings-note">{t("settings.workspace.note")}</p>
              <div className="settings-subsection">
                <h3 className="settings-subsection__title">
                  {t("settings.workspace.writingGroup")}
                </h3>
                <div className="settings-stack">
                  <SettingsToggleRow
                    label={t("settings.workspace.writingOutline")}
                    checked={paneDefaults.writingOutlineOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        WRITING_OUTLINE_OPEN_KEY,
                        "writingOutlineOpen",
                        value,
                      )
                    }
                  />
                  <SettingsToggleRow
                    label={t("settings.workspace.writingProperties")}
                    checked={paneDefaults.writingPropertiesOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        WRITING_PROPERTIES_OPEN_KEY,
                        "writingPropertiesOpen",
                        value,
                      )
                    }
                  />
                </div>
              </div>
              <div className="settings-subsection">
                <h3 className="settings-subsection__title">
                  {t("settings.workspace.knowledgeGroup")}
                </h3>
                <div className="settings-stack">
                  <SettingsToggleRow
                    label={t("settings.workspace.knowledgeFilters")}
                    checked={paneDefaults.knowledgeFiltersOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        KNOWLEDGE_FILTERS_OPEN_KEY,
                        "knowledgeFiltersOpen",
                        value,
                      )
                    }
                  />
                  <SettingsToggleRow
                    label={t("settings.workspace.knowledgeEntries")}
                    checked={paneDefaults.knowledgeEntriesOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        KNOWLEDGE_ENTRIES_OPEN_KEY,
                        "knowledgeEntriesOpen",
                        value,
                      )
                    }
                  />
                  <SettingsToggleRow
                    label={t("settings.workspace.knowledgeDetail")}
                    checked={paneDefaults.knowledgeDetailOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        KNOWLEDGE_DETAIL_OPEN_KEY,
                        "knowledgeDetailOpen",
                        value,
                      )
                    }
                  />
                  <SettingsToggleRow
                    label={t("settings.workspace.knowledgeGraph")}
                    checked={paneDefaults.knowledgeGraphOpen}
                    onCheckedChange={(value) =>
                      updatePaneDefault(
                        KNOWLEDGE_GRAPH_OPEN_KEY,
                        "knowledgeGraphOpen",
                        value,
                      )
                    }
                  />
                </div>
              </div>
              <div className="settings-actions">
                <button
                  type="button"
                  className="button--ghost"
                  onClick={handleResetWorkspaceLayout}
                >
                  {t("settings.workspace.reset")}
                </button>
              </div>
              {layoutResetFlash ? (
                <p className="status status--ok">
                  {t("settings.workspace.resetDone")}
                </p>
              ) : null}
            </SettingsPanel>
          ) : null}

          {section === "ai" ? (
            <SettingsPanel
              title={t("settings.ai.sectionTitle")}
              description={t("settings.ai.sectionDescription")}
            >
              <div className="settings-stack">
                <SettingsToggleRow
                  id={agentPanelSwitchId}
                  label={t("settings.ai.agentPanelExpanded")}
                  hint={t("settings.ai.agentPanelExpandedHint")}
                  hintId={agentPanelHintId}
                  checked={agentPanelExpanded}
                  onCheckedChange={setAndPersistAgentPanelExpanded}
                />
                <SettingsToggleRow
                  id={relWritesSwitchId}
                  label={t("settings.ai.allowRelationshipWrites")}
                  hint={t("settings.ai.allowRelationshipWritesHint")}
                  hintId={relWritesHintId}
                  checked={allowRelationshipWrites}
                  onCheckedChange={setAndPersistAgentAllowRelationshipWrites}
                />
              </div>
              <div className="settings-divider" />
              <AiProviderSettingsSection />
            </SettingsPanel>
          ) : null}

          {section === "data" ? (
            <SettingsPanel
              title={t("settings.data.title")}
              description={t("settings.data.description")}
            >
              <p className="settings-note">{t("settings.data.note")}</p>
              {pathsStatus.kind === "loading" ? (
                <p className="status">{t("settings.data.pathsLoading")}</p>
              ) : null}
              {pathsStatus.kind === "error" ? (
                <p className="status status--error">
                  {t("settings.data.pathsError")}
                </p>
              ) : null}
              {pathsInfo ? (
                <dl className="settings-about settings-about--paths">
                  <div>
                    <dt>{t("settings.data.appDataDir")}</dt>
                    <dd className="settings-path">{pathsInfo.app_data_dir}</dd>
                  </div>
                  <div>
                    <dt>{t("settings.data.databasePath")}</dt>
                    <dd className="settings-path">{pathsInfo.database_path}</dd>
                  </div>
                </dl>
              ) : null}
              <div className="settings-actions">
                <button
                  type="button"
                  className="button--ghost"
                  disabled={openFolderBusy || pathsStatus.kind !== "ready"}
                  onClick={() => void handleOpenDataFolder()}
                >
                  {openFolderBusy
                    ? t("settings.data.openFolderBusy")
                    : t("settings.data.openFolder")}
                </button>
                <button
                  type="button"
                  disabled={dataBusy}
                  onClick={() => void runBackup()}
                >
                  {t("settings.data.backup")}
                </button>
                <button
                  type="button"
                  disabled={dataBusy}
                  onClick={() => void runRestore()}
                >
                  {t("settings.data.restore")}
                </button>
              </div>
              {openFolderError ? (
                <p className="status status--error">
                  {t("settings.data.openFolderError")}
                </p>
              ) : null}
              <DataOpView status={dataOp} />
            </SettingsPanel>
          ) : null}

          {section === "about" ? (
            <SettingsPanel
              title={t("settings.about.title")}
              description={t("settings.about.description")}
            >
              <dl className="settings-about">
                <div>
                  <dt>{t("settings.about.name")}</dt>
                  <dd>OPALUS</dd>
                </div>
                <div>
                  <dt>{t("settings.about.version")}</dt>
                  <dd>0.3.5</dd>
                </div>
                <div>
                  <dt>{t("settings.about.focus")}</dt>
                  <dd>{t("settings.about.focusValue")}</dd>
                </div>
                {pathsInfo ? (
                  <div>
                    <dt>{t("settings.about.dataDir")}</dt>
                    <dd className="settings-path">{pathsInfo.app_data_dir}</dd>
                  </div>
                ) : null}
              </dl>
            </SettingsPanel>
          ) : null}
        </div>
      </div>

      {restoreConfirmPath != null ? (
        <ConfirmDialog
          title={t("settings.data.restoreDialogTitle")}
          message={restoreConfirmMessage(locale)}
          confirmLabel={
            dataBusy && dataOp.kind === "loading" && dataOp.action === "restore"
              ? t("settings.data.restoring")
              : t("settings.data.restore")
          }
          busy={dataBusy}
          danger
          onCancel={() => {
            if (!dataBusy) {
              setRestoreConfirmPath(null);
            }
          }}
          onConfirm={() => void confirmRestore()}
        />
      ) : null}
    </div>
  );
}

function SettingsPanel({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-panel">
      <header className="settings-panel__head">
        <h2 className="settings-panel__title">{title}</h2>
        <p className="settings-panel__description">{description}</p>
      </header>
      <div className="settings-panel__body">{children}</div>
    </section>
  );
}

function SettingsToggleRow({
  id,
  label,
  hint,
  hintId,
  checked,
  onCheckedChange,
}: {
  id?: string;
  label: string;
  hint?: string;
  hintId?: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
}) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  return (
    <div className="settings-row">
      <div className="settings-row__copy">
        <label className="settings-row__label" htmlFor={switchId}>
          {label}
        </label>
        {hint ? (
          <p className="settings-row__hint" id={hintId}>
            {hint}
          </p>
        ) : null}
      </div>
      <Switch
        id={switchId}
        checked={checked}
        aria-describedby={hintId}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

function SettingsSelectRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="settings-row settings-row--select">
      <div className="settings-row__copy">
        <span className="settings-row__label">{label}</span>
        {hint ? <p className="settings-row__hint">{hint}</p> : null}
      </div>
      <div className="settings-row__control">{children}</div>
    </div>
  );
}

function DataOpView({ status }: { status: DataOpStatus }) {
  const t = useT();
  const { locale } = useLocale();

  if (status.kind === "idle") {
    return <p className="status">{t("settings.data.idle")}</p>;
  }
  if (status.kind === "loading") {
    return (
      <p className="status">
        {status.action === "backup"
          ? t("settings.data.backingUp")
          : t("settings.data.restoring")}
      </p>
    );
  }
  if (status.kind === "error") {
    return (
      <p className="status status--error">
        {formatDataOpError(status.error, status.op, locale)}
      </p>
    );
  }
  if (status.action === "backup") {
    return (
      <p className="status status--ok">{t("settings.data.backupSuccess")}</p>
    );
  }
  return (
    <p className="status status--ok">
      {formatRestoreSuccess(status.report, locale)}
    </p>
  );
}
