-- AI provider configuration metadata only (ADR-023 / ADR-024).
-- API keys live in the OS credential store; never in this table.

CREATE TABLE ai_provider_configs (
    id TEXT PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    model TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (enabled IN (0, 1)),
    CHECK (length(trim(display_name)) > 0),
    CHECK (length(trim(base_url)) > 0),
    CHECK (length(trim(model)) > 0)
);

-- At most one enabled row (MVP singleton).
CREATE UNIQUE INDEX idx_ai_provider_configs_one_enabled
    ON ai_provider_configs (enabled)
    WHERE enabled = 1;

CREATE INDEX idx_ai_provider_configs_updated
    ON ai_provider_configs (updated_at DESC);
