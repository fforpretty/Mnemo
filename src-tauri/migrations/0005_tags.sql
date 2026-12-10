-- Project-scoped tags and knowledge-entry associations (Phase 3.2).
-- Polymorphic EntityTag is deferred; this slice is entry-only.

-- Enable composite foreign keys from knowledge_entry_tags (id is already unique).
CREATE UNIQUE INDEX idx_knowledge_entries_id_project
    ON knowledge_entries (id, project_id);

CREATE TABLE tags (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (id, project_id),
    FOREIGN KEY (project_id) REFERENCES projects (id)
);

CREATE UNIQUE INDEX idx_tags_project_name
    ON tags (project_id, name);

CREATE INDEX idx_tags_project
    ON tags (project_id);

CREATE TABLE knowledge_entry_tags (
    entry_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (entry_id, tag_id),
    FOREIGN KEY (tag_id, project_id)
        REFERENCES tags (id, project_id)
        ON DELETE CASCADE,
    FOREIGN KEY (entry_id, project_id)
        REFERENCES knowledge_entries (id, project_id)
        ON DELETE CASCADE
);

CREATE INDEX idx_knowledge_entry_tags_project_tag
    ON knowledge_entry_tags (project_id, tag_id);

CREATE INDEX idx_knowledge_entry_tags_project_entry
    ON knowledge_entry_tags (project_id, entry_id);
