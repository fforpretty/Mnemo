-- Polymorphic relationships between chapters and knowledge entries (Phase 3.3).
-- Endpoint existence and same-project membership are enforced in Rust, not by FKs.

CREATE TABLE relationships (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    relationship_type TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (project_id) REFERENCES projects (id),
    CHECK (source_type IN ('chapter', 'knowledge_entry')),
    CHECK (target_type IN ('chapter', 'knowledge_entry')),
    CHECK (length(trim(relationship_type)) > 0),
    CHECK (NOT (source_type = target_type AND source_id = target_id))
);

CREATE UNIQUE INDEX idx_relationships_endpoints_type
    ON relationships (
        source_type,
        source_id,
        target_type,
        target_id,
        relationship_type
    );

CREATE INDEX idx_relationships_project
    ON relationships (project_id);

CREATE INDEX idx_relationships_source
    ON relationships (source_type, source_id);

CREATE INDEX idx_relationships_target
    ON relationships (target_type, target_id);
