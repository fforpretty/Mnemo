-- Multi-chat Agent sessions (Cursor-style). Replaces singleton agent_sessions.
-- Migrates the legacy id='global' row into one chat session, then drops the old table.

CREATE TABLE IF NOT EXISTS agent_chat_sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    messages_json TEXT NOT NULL DEFAULT '[]',
    journal_json TEXT NOT NULL DEFAULT '[]'
);

INSERT INTO agent_chat_sessions (id, title, created_at, updated_at, messages_json, journal_json)
SELECT
    '00000000-0000-4000-8000-000000000001',
    '对话',
    COALESCE(updated_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    COALESCE(updated_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    COALESCE(messages_json, '[]'),
    COALESCE(journal_json, '[]')
FROM agent_sessions
WHERE id = 'global';

DROP TABLE IF EXISTS agent_sessions;
