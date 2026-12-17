import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Icon, type IconName } from "../components/Icon";
import { Switch } from "../components/Switch";
import { useLocale, useT } from "../i18n";
import {
  getAgentAllowRelationshipWrites,
  setAndPersistAgentAllowRelationshipWrites,
  subscribeAgentAllowRelationshipWrites,
} from "../preferences/agentRelationshipsStore";
import {
  getAutosaveEnabled,
  setAndPersistAutosaveEnabled,
  subscribeAutosaveEnabled,
} from "../preferences/autosaveStore";
import {
  getThemePreference,
  setAndPersistThemePreference,
  subscribeThemePreference,
  type ThemePreference,
} from "../preferences/themeStore";
import { backupDatabase } from "../services/backup";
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
  const [theme, setTheme] = useState<ThemePreference>(() => getThemePreference());
  const [autosaveEnabled, setAutosaveEnabled] = useState(() =>
    getAutosaveEnabled(),
  );
  const [allowRelationshipWrites, setAllowRelationshipWrites] = useState(() =>
    getAgentAllowRelationshipWrites(),
  );
  const [dataOp, setDataOp] = useState<DataOpStatus>({ kind: "idle" });
  const [restoreConfirmPath, setRestoreConfirmPath] = useState<string | null>(
    null,
  );
  const dataBusyRef = useRef(false);
  const autosaveSwitchId = useId();
  const autosaveHintId = useId();
  const relWritesSwitchId = useId();
  const relWritesHintId = useId();

  useEffect(() => {
    return subscribeThemePreference(setTheme);
  }, []);

  useEffect(() => {
    return subscribeAutosaveEnabled(setAutosaveEnabled);
  }, []);

  useEffect(() => {
    return subscribeAgentAllowRelationshipWrites(setAllowRelationshipWrites);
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

  function handleLanguageChange(next: string) {
    applyLanguageSelection(locale, next, setLocale);
  }

  const dataBusy = dataOp.kind === "loading";

  return (
    <div className="page-stack settings-page">
      <div className="settings-grid">
        <SettingsGroup
          icon="appearance"
          title={t("settings.appearance.title")}
          description={t("settings.appearance.description")}
        >
          <p className="settings-note">{t("settings.appearance.note")}</p>
          <label className="settings-field">
            <span>{t("settings.appearance.theme")}</span>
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
              <option value="dark">{t("settings.appearance.theme.dark")}</option>
              <option value="system">
                {t("settings.appearance.theme.system")}
              </option>
            </select>
          </label>
        </SettingsGroup>

        <SettingsGroup
          icon="language"
          title={t("settings.language.title")}
          description={t("settings.language.description")}
        >
          <p className="settings-note">{t("settings.language.note")}</p>
          <label className="settings-field">
            <span>{t("settings.language.label")}</span>
            <select
              value={locale}
              aria-label={t("settings.language.aria")}
              onChange={(event) => handleLanguageChange(event.target.value)}
            >
              {LANGUAGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </SettingsGroup>
      </div>

      <SettingsGroup
        icon="editor"
        title={t("settings.editor.title")}
        description={t("settings.editor.description")}
      >
        <div className="settings-pref-row">
          <div className="settings-pref-row__copy">
            <label
              className="settings-pref-row__label"
              htmlFor={autosaveSwitchId}
            >
              {t("settings.editor.autosaveEnabled")}
            </label>
            <p className="settings-pref-row__hint" id={autosaveHintId}>
              {t("settings.editor.autosaveHint")}
            </p>
          </div>
          <Switch
            id={autosaveSwitchId}
            checked={autosaveEnabled}
            aria-describedby={autosaveHintId}
            onCheckedChange={setAndPersistAutosaveEnabled}
          />
        </div>
      </SettingsGroup>

      <SettingsGroup
        icon="sparkles"
        title={t("settings.ai.sectionTitle")}
        description={t("settings.ai.sectionDescription")}
      >
        <div className="settings-pref-row">
          <div className="settings-pref-row__copy">
            <label
              className="settings-pref-row__label"
              htmlFor={relWritesSwitchId}
            >
              {t("settings.ai.allowRelationshipWrites")}
            </label>
            <p className="settings-pref-row__hint" id={relWritesHintId}>
              {t("settings.ai.allowRelationshipWritesHint")}
            </p>
          </div>
          <Switch
            id={relWritesSwitchId}
            checked={allowRelationshipWrites}
            aria-describedby={relWritesHintId}
            onCheckedChange={setAndPersistAgentAllowRelationshipWrites}
          />
        </div>
        <AiProviderSettingsSection />
      </SettingsGroup>

      <SettingsGroup
        icon="database"
        title={t("settings.data.title")}
        description={t("settings.data.description")}
      >
        <p className="settings-note">{t("settings.data.note")}</p>
        <div className="settings-actions">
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
        <DataOpView status={dataOp} />
      </SettingsGroup>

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

      <SettingsGroup
        icon="info"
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
        </dl>
      </SettingsGroup>
    </div>
  );
}

function SettingsGroup({
  icon,
  title,
  description,
  children,
}: {
  icon?: IconName;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="panel settings-group">
      <div className="settings-group__head">
        {icon ? (
          <span className="settings-group__icon" aria-hidden="true">
            <Icon name={icon} size={18} />
          </span>
        ) : null}
        <div className="settings-group__heading">
          <h2 className="settings-group__title">{title}</h2>
          <p className="settings-group__description">{description}</p>
        </div>
      </div>
      {children}
    </section>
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
