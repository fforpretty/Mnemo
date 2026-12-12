import { useRef, useState, type ReactNode } from "react";
import { open, save } from "@tauri-apps/plugin-dialog";
import { PageHeader } from "../components/PageHeader";
import { checkDatabase, pingBackend } from "../services/app";
import { backupDatabase } from "../services/backup";
import { AppError } from "../services/errors";
import { restoreDatabase } from "../services/restore";
import type { DbHealthResponse, PingResponse } from "../types/commands";
import { AiProviderSettingsSection } from "./AiProviderSettingsSection";
import {
  defaultBackupFileName,
  formatDataOpError,
  formatRestoreSuccess,
  RESTORE_CONFIRM_MESSAGE,
} from "./settingsDataOps";

type ProbeStatus =
  | { kind: "idle" }
  | { kind: "loading"; action: string }
  | { kind: "ping"; value: PingResponse }
  | { kind: "db"; value: DbHealthResponse }
  | { kind: "error"; message: string };

type DataOpStatus =
  | { kind: "idle" }
  | { kind: "loading"; action: "backup" | "restore" }
  | { kind: "ok"; message: string }
  | { kind: "error"; message: string };

const SQLITE_FILTER = {
  name: "SQLite database",
  extensions: ["sqlite", "db"],
};

export type SettingsPageProps = {
  onRestoreSucceeded: () => void;
  onRestoreBusyChange: (busy: boolean) => void;
};

export function SettingsPage({
  onRestoreSucceeded,
  onRestoreBusyChange,
}: SettingsPageProps) {
  const [probe, setProbe] = useState<ProbeStatus>({ kind: "idle" });
  const [dataOp, setDataOp] = useState<DataOpStatus>({ kind: "idle" });
  const dataBusyRef = useRef(false);

  async function runPing() {
    setProbe({ kind: "loading", action: "ping" });
    try {
      const value = await pingBackend();
      setProbe({ kind: "ping", value });
    } catch (error) {
      setProbe({ kind: "error", message: formatProbeError(error) });
    }
  }

  async function runDbHealth() {
    setProbe({ kind: "loading", action: "database" });
    try {
      const value = await checkDatabase();
      setProbe({ kind: "db", value });
    } catch (error) {
      setProbe({ kind: "error", message: formatProbeError(error) });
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
        title: "Backup database",
        filters: [SQLITE_FILTER],
        defaultPath: defaultBackupFileName(),
      });
      if (path === null) {
        setDataOp({ kind: "idle" });
        return;
      }
      await backupDatabase(path);
      setDataOp({ kind: "ok", message: "Backup succeeded." });
    } catch (error) {
      setDataOp({ kind: "error", message: formatDataOpError(error, "backup") });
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
        title: "Restore database",
        multiple: false,
        directory: false,
        filters: [SQLITE_FILTER],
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
      if (!window.confirm(RESTORE_CONFIRM_MESSAGE)) {
        setDataOp({ kind: "idle" });
        return;
      }
      const report = await restoreDatabase(path);
      onRestoreSucceeded();
      setDataOp({ kind: "ok", message: formatRestoreSuccess(report) });
    } catch (error) {
      setDataOp({ kind: "error", message: formatDataOpError(error, "restore") });
    } finally {
      dataBusyRef.current = false;
      onRestoreBusyChange(false);
    }
  }

  const dataBusy = dataOp.kind === "loading";

  return (
    <div className="page-stack settings-page">
      <SettingsGroup
        title="Appearance"
        description="Theme and density controls will live here."
      >
        <p className="settings-note">
          Theme persistence arrives with AppSettings. Light theme is active; dark
          tokens are reserved in CSS.
        </p>
        <label className="settings-field">
          <span>Theme</span>
          <select disabled defaultValue="light" aria-disabled="true">
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System</option>
          </select>
        </label>
      </SettingsGroup>

      <SettingsGroup
        title="Language"
        description="Interface language preferences."
      >
        <p className="settings-note">
          Language selection is a Phase 1 placeholder.
        </p>
        <label className="settings-field">
          <span>Language</span>
          <select disabled defaultValue="en" aria-disabled="true">
            <option value="en">English</option>
            <option value="zh-Hans">简体中文</option>
          </select>
        </label>
      </SettingsGroup>

      <SettingsGroup
        title="Editor"
        description="Markdown editor and autosave preferences."
      >
        <p className="settings-note">
          Editor options will connect after the writing module ships.
        </p>
        <label className="settings-field">
          <span>Autosave delay (ms)</span>
          <input
            type="number"
            disabled
            defaultValue={800}
            aria-disabled="true"
          />
        </label>
      </SettingsGroup>

      <SettingsGroup
        title="AI Provider"
        description="OpenAI-compatible provider metadata and API keys."
      >
        <AiProviderSettingsSection />
      </SettingsGroup>

      <SettingsGroup
        title="Data"
        description="Local database, backup, and diagnostics."
      >
        <p className="settings-note">
          Backup copies the live database to a file you choose. Restore replaces
          the live database from a backup after confirmation.
        </p>
        <div className="settings-actions">
          <button
            type="button"
            disabled={dataBusy}
            onClick={() => void runBackup()}
          >
            Backup
          </button>
          <button
            type="button"
            disabled={dataBusy}
            onClick={() => void runRestore()}
          >
            Restore
          </button>
        </div>
        <DataOpView status={dataOp} />

        <p className="settings-note">Phase 0 health probes remain available here.</p>
        <div className="settings-actions">
          <button type="button" onClick={() => void runPing()}>
            Ping Rust
          </button>
          <button type="button" onClick={() => void runDbHealth()}>
            Test SQLite
          </button>
        </div>
        <ProbeView status={probe} />
      </SettingsGroup>

      <SettingsGroup title="About" description="Application identity.">
        <dl className="settings-about">
          <div>
            <dt>Name</dt>
            <dd>Mnemo</dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>0.1.0</dd>
          </div>
          <div>
            <dt>Focus</dt>
            <dd>Local-first novel writing and knowledge workspace</dd>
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
  if (status.kind === "idle") {
    return <p className="status">Diagnostics idle.</p>;
  }
  if (status.kind === "loading") {
    return <p className="status">Running {status.action}…</p>;
  }
  if (status.kind === "error") {
    return <p className="status status--error">{status.message}</p>;
  }
  if (status.kind === "ping") {
    return (
      <p className="status status--ok">
        {status.value.ok ? "OK" : "Failed"} — {status.value.message}
      </p>
    );
  }
  return (
    <div
      className={status.value.ok ? "status status--ok" : "status status--error"}
    >
      <p>
        {status.value.ok
          ? "SQLite round-trip succeeded."
          : "SQLite round-trip mismatch."}
      </p>
      <p>Path: {status.value.db_path}</p>
      <p>
        Wrote {status.value.written_value}, read {status.value.read_value}
      </p>
    </div>
  );
}

function DataOpView({ status }: { status: DataOpStatus }) {
  if (status.kind === "idle") {
    return <p className="status">Backup / Restore idle.</p>;
  }
  if (status.kind === "loading") {
    return (
      <p className="status">
        {status.action === "backup" ? "Backing up…" : "Restoring…"}
      </p>
    );
  }
  if (status.kind === "error") {
    return <p className="status status--error">{status.message}</p>;
  }
  return <p className="status status--ok">{status.message}</p>;
}

function formatProbeError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
