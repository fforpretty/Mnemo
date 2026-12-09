import { useState } from "react";
import { checkDatabase, pingBackend } from "./services/app";
import { AppError } from "./services/errors";
import type { DbHealthResponse, PingResponse } from "./types/commands";

type Status =
  | { kind: "idle" }
  | { kind: "loading"; action: string }
  | { kind: "ping"; value: PingResponse }
  | { kind: "db"; value: DbHealthResponse }
  | { kind: "error"; message: string };

export function App() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function runPing() {
    setStatus({ kind: "loading", action: "ping" });
    try {
      const value = await pingBackend();
      setStatus({ kind: "ping", value });
    } catch (error) {
      setStatus({ kind: "error", message: formatError(error) });
    }
  }

  async function runDbHealth() {
    setStatus({ kind: "loading", action: "database" });
    try {
      const value = await checkDatabase();
      setStatus({ kind: "db", value });
    } catch (error) {
      setStatus({ kind: "error", message: formatError(error) });
    }
  }

  return (
    <main className="page">
      <h1>Mnemo</h1>
      <p className="lede">Phase 0 foundation: desktop shell, Rust commands, and SQLite.</p>
      <div className="actions">
        <button type="button" onClick={() => void runPing()}>
          Ping Rust
        </button>
        <button type="button" onClick={() => void runDbHealth()}>
          Test SQLite
        </button>
      </div>
      <StatusView status={status} />
    </main>
  );
}

function StatusView({ status }: { status: Status }) {
  if (status.kind === "idle") {
    return <p className="status">Ready. Use the buttons to verify Phase 0.</p>;
  }
  if (status.kind === "loading") {
    return <p className="status">Running {status.action}…</p>;
  }
  if (status.kind === "error") {
    return <p className="status error">{status.message}</p>;
  }
  if (status.kind === "ping") {
    return (
      <p className="status ok">
        {status.value.ok ? "OK" : "Failed"} — {status.value.message}
      </p>
    );
  }
  return (
    <div className={status.value.ok ? "status ok" : "status error"}>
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
