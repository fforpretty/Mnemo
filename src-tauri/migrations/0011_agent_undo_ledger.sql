-- Agent WRITE undo ledger (ADR-030 apply-then-undo).
CREATE TABLE IF NOT EXISTS agent_undo_entries (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    project_id TEXT,
    tool_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    inverse_json TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_undo_task ON agent_undo_entries (task_id);
CREATE INDEX IF NOT EXISTS idx_agent_undo_session_status ON agent_undo_entries (session_id, status);
CREATE INDEX IF NOT EXISTS idx_agent_undo_expires ON agent_undo_entries (expires_at);
