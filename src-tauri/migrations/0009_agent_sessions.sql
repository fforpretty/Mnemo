-- Phase 7-I: persisted Global Agent session (nullable bound project).
--
-- One logical global session row (`id = 'global'`). ADR-029 requires Global
-- Session rows with a nullable bound project; no per-project-only assumption.
-- Messages and journal are stored as JSON blobs owned by the Agent Runtime;
-- SQLite is not the source of truth for business entities.
CREATE TABLE IF NOT EXISTS agent_sessions (
    id TEXT PRIMARY KEY,
    bound_project_id TEXT,
    messages_json TEXT NOT NULL DEFAULT '[]',
    journal_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
);
