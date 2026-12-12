import { useRef, useState, type ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { PageHeader } from "../components/PageHeader";
import { getLocale, useLocale, useT } from "../i18n";
import { checkDatabase, pingBackend } from "../services/app";
import { backupDatabase } from "../services/backup";
import { restoreDatabase } from "../services/restore";
import type { DbHealthResponse, PingResponse, RestoreReport } from "../types/commands";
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

type ProbeStatus =
  | { kind: "idle" }
  | { kind: "loading"; action: "ping" | "database" }
  | { kind: "ping"; value: PingResponse }
  | { kind: "db"; value: DbHealthResponse }
  | { kind: "error"; error: unknown };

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
  const [probe, setProbe] = useState<ProbeStatus>({ kind: "idle" });
  const [dataOp, setDataOp] = useState<DataOpStatus>({ kind: "idle" });
  const dataBusyRef = useRef(false);

  function sqliteFilter() {
    return {
      name: t("settings.data.sqliteFilter"),
      extensions: ["sqlite", "db"],
    };
  }

  async function runPing() {
    setProbe({ kind: "loading", action: "ping" });
    try {
      const value = await pingBackend();
      setProbe({ kind: "ping", value });
    } catch (error) {
      setProbe({ kind: "error", error });
    }
  }

  async function runDbHealth() {
    setProbe({ kind: "loading", action: "database" });
    try {
      const value = await checkDatabase();
      setProbe({ kind: "db", value });
    } catch (error) {
      setProbe({ kind: "error", error });
    }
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
    if (dataBusyRef.current) {
      return;
    }
    dataBusyRef.current = true;
    setDataOp({ kind: "loading", action: "restore" });
    onRestoreBusyChange(true);
    try {
      const selected = await open({
        title: t("settings.data.restoreDialogTitle"),
        multiple: false,
        directory: false,
        filters: [sqliteFilter()],
      });
      if (selected === null) {
        setDataOp({ kind: "idle" });
        return;
      }
      const path =
        typeof selected === "string" ? selected : (selected[0] ?? null);
      if (path === null) {
        setDataOp({ kind: "idle" });
        return;
      }
      if (!window.confirm(restoreConfirmMessage(getLocale()))) {
        setDataOp({ kind: "idle" });
        return;
      }
      const report = await restoreDatabase(path);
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
      <SettingsGroup
        title={t("settings.appearance.title")}
        description={t("settings.appearance.description")}
      >
        <p className="settings-note">{t("settings.appearance.note")}</p>
        <label className="settings-field">
          <span>{t("settings.appearance.theme")}</span>
          <select disabled defaultValue="light" aria-disabled="true">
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

      <SettingsGroup
        title={t("settings.editor.title")}
        description={t("settings.editor.description")}
      >
        <p className="settings-note">{t("settings.editor.note")}</p>
        <label className="settings-field">
          <span>{t("settings.editor.autosaveDelay")}</span>
          <input
            type="number"
            disabled
            defaultValue={800}
            aria-disabled="true"
          />
        </label>
      </SettingsGroup>

      <SettingsGroup
        title={t("settings.ai.sectionTitle")}
        description={t("settings.ai.sectionDescription")}
      >
        <AiProviderSettingsSection />
      </SettingsGroup>

      <SettingsGroup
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

        <p className="settings-note">{t("settings.data.probeNote")}</p>
        <div className="settings-actions">
          <button type="button" onClick={() => void runPing()}>
            {t("settings.data.ping")}
          </button>
          <button type="button" onClick={() => void runDbHealth()}>
            {t("settings.data.testSqlite")}
          </button>
        </div>
        <ProbeView status={probe} />
      </SettingsGroup>

      <SettingsGroup
        title={t("settings.about.title")}
        description={t("settings.about.description")}
      >
        <dl className="settings-about">
          <div>
            <dt>{t("settings.about.name")}</dt>
            <dd>Mnemo</dd>
          </div>
          <div>
            <dt>{t("settings.about.version")}</dt>
            <dd>0.1.0</dd>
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
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="panel settings-group">
      <PageHeader title={title} description={description} />
      {children}
    </section>
  );
}

function ProbeView({ status }: { status: ProbeStatus }) {
  const t = useT();

  if (status.kind === "idle") {
    return <p className="status">{t("settings.data.probeIdle")}</p>;
  }
  if (status.kind === "loading") {
    const actionLabel =
      status.action === "ping"
        ? t("settings.data.probeAction.ping")
        : t("settings.data.probeAction.database");
    return (
      <p className="status">
        {t("settings.data.probeRunning", { action: actionLabel })}
      </p>
    );
  }
  if (status.kind === "error") {
    return (
      <p className="status status--error">
        {t("settings.data.probeError")}
      </p>
    );
  }
  if (status.kind === "ping") {
    return (
      <p className="status status--ok">
        {status.value.ok
          ? t("settings.data.probeOk")
          : t("settings.data.probeFailed")}{" "}
        — {status.value.message}
      </p>
    );
  }
  return (
    <div
      className={status.value.ok ? "status status--ok" : "status status--error"}
    >
      <p>
        {status.value.ok
          ? t("settings.data.sqliteOk")
          : t("settings.data.sqliteMismatch")}
      </p>
      <p>{t("settings.data.probePath", { path: status.value.db_path })}</p>
      <p>
        {t("settings.data.probeValues", {
          written: status.value.written_value,
          read: status.value.read_value,
        })}
      </p>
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
