-- Explicit provider tool-calling capability (Phase 7-E).
-- Default 0 = unsupported. Never infer from model name.
-- Values must be 0 or 1 (enforced in application layer).

ALTER TABLE ai_provider_configs
ADD COLUMN supports_tools INTEGER NOT NULL DEFAULT 0;
