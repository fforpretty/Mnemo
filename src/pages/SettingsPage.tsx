import { useState, type ReactNode } from "react";
import { PageHeader } from "../components/PageHeader";
import { checkDatabase, pingBackend } from "../services/app";
import { AppError } from "../services/errors";
import type { DbHealthResponse, PingResponse } from "../types/commands";

type ProbeStatus =
  | { kind: "idle" }
  | { kind: "loading"; action: string }
  | { kind: "ping"; value: PingResponse }
  | { kind: "db"; value: DbHealthResponse }
  | { kind: "error"; message: string };

export function SettingsPage() {
  const [probe, setProbe] = useState<ProbeStatus>({ kind: "idle" });

  async function runPing() {
    setProbe({ kind: "loading", action: "ping" });
    try {
      const value = await pingBackend();
      setProbe({ kind: "ping", value });
    } catch (error) {
      setProbe({ kind: "error", message: formatError(error) });
    }
  }

  async function runDbHealth() {
    setProbe({ kind: "loading", action: "database" });
    try {
      const value = await checkDatabase();
      setProbe({ kind: "db", value });
    } catch (error) {
      setProbe({ kind: "error", message: formatError(error) });
    }
  }

  return (
    <div className="page-stack settings-page">
      <SettingsGroup
        title="Appearance"
        description="Theme and density controls will live here."
      >
        <p className="settings-note">Theme persistence arrives with AppSettings. Light theme is active; dark tokens are reserved in CSS.</p>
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
        <p className="settings-note">Language selection is a Phase 1 placeholder.</p>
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
        <p className="settings-note">Editor options will connect after the writing module ships.</p>
        <label className="settings-field">
          <span>Autosave delay (ms)</span>
          <input type="number" disabled defaultValue={800} aria-disabled="true" />
        </label>
      </SettingsGroup>

      <SettingsGroup
        title="Data"
        description="Local database, backup, and diagnostics."
      >
        <p className="settings-note">Backup and restore arrive later. Phase 0 health probes remain available here.</p>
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
    <div className={status.value.ok ? "status status--ok" : "status status--error"}>
      <p>{status.value.ok ? "SQLite round-trip succeeded." : "SQLite round-trip mismatch."}</p>
      <p>Path: {status.value.db_path}</p>
      <p>
        Wrote {status.value.written_value}, read {status.value.read_value}
      </p>
    </div>
  );
}

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
