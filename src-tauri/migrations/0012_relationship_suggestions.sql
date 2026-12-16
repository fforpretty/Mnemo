-- Local / AI relationship suggestions (P0). Formal links remain in `relationships`.

CREATE TABLE relationship_suggestions (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    focus_type TEXT NOT NULL,
    focus_id TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    suggested_type TEXT NOT NULL,
    reason_code TEXT NOT NULL,
    reason_params TEXT NOT NULL DEFAULT '{}',
    score REAL NOT NULL DEFAULT 0,
    signals TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    origin TEXT NOT NULL DEFAULT 'local',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (project_id) REFERENCES projects (id),
    CHECK (focus_type IN ('chapter', 'knowledge_entry')),
    CHECK (source_type IN ('chapter', 'knowledge_entry')),
    CHECK (target_type IN ('chapter', 'knowledge_entry')),
    CHECK (status IN ('pending', 'accepted', 'dismissed')),
    CHECK (origin IN ('local', 'agent')),
    CHECK (length(trim(suggested_type)) > 0),
    CHECK (length(trim(reason_code)) > 0),
    CHECK (NOT (source_type = target_type AND source_id = target_id))
);

CREATE UNIQUE INDEX idx_relationship_suggestions_endpoints
    ON relationship_suggestions (
        focus_type,
        focus_id,
        source_type,
        source_id,
        target_type,
        target_id
    );

CREATE INDEX idx_relationship_suggestions_focus_status
    ON relationship_suggestions (focus_type, focus_id, status);

CREATE INDEX idx_relationship_suggestions_project
    ON relationship_suggestions (project_id);
