-- Knowledge types (built-in global + custom per project) and entries (project-scoped).
-- Relationship / Tag tables are deferred to later Phase 3 slices.

CREATE TABLE knowledge_types (
    id TEXT NOT NULL,
    project_id TEXT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_builtin INTEGER NOT NULL,
    schema TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    PRIMARY KEY (id),
    CHECK (
        (is_builtin = 1 AND project_id IS NULL)
        OR (is_builtin = 0 AND project_id IS NOT NULL)
    ),
    CHECK (is_builtin IN (0, 1)),
    FOREIGN KEY (project_id) REFERENCES projects (id)
);

CREATE UNIQUE INDEX idx_knowledge_types_builtin_name
    ON knowledge_types (name)
    WHERE is_builtin = 1;

CREATE UNIQUE INDEX idx_knowledge_types_project_name
    ON knowledge_types (project_id, name)
    WHERE project_id IS NOT NULL;

CREATE INDEX idx_knowledge_types_project
    ON knowledge_types (project_id);

CREATE TABLE knowledge_entries (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    type_id TEXT NOT NULL,
    name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    custom_fields TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY (project_id) REFERENCES projects (id),
    FOREIGN KEY (type_id) REFERENCES knowledge_types (id)
);

CREATE INDEX idx_knowledge_entries_project
    ON knowledge_entries (project_id);

CREATE INDEX idx_knowledge_entries_project_type
    ON knowledge_entries (project_id, type_id);

CREATE INDEX idx_knowledge_entries_project_name
    ON knowledge_entries (project_id, name);

CREATE INDEX idx_knowledge_entries_type
    ON knowledge_entries (type_id);

-- Fixed UUIDs for built-in types (also declared in models/knowledge_type.rs).
INSERT OR IGNORE INTO knowledge_types (
    id, project_id, name, description, is_builtin, schema, created_at
) VALUES
    (
        '11111111-1111-4111-8111-111111111101',
        NULL,
        'Character',
        'A protagonist, supporting character, or other person.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    ),
    (
        '11111111-1111-4111-8111-111111111102',
        NULL,
        'Location',
        'A city, region, building, or other place.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    ),
    (
        '11111111-1111-4111-8111-111111111103',
        NULL,
        'Event',
        'A historical or ongoing event.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    ),
    (
        '11111111-1111-4111-8111-111111111104',
        NULL,
        'Object',
        'An important item or artifact.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    ),
    (
        '11111111-1111-4111-8111-111111111105',
        NULL,
        'Organization',
        'A faction, guild, institution, or other group.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    ),
    (
        '11111111-1111-4111-8111-111111111106',
        NULL,
        'World Rule',
        'A rule governing the fictional world.',
        1,
        '{}',
        '2024-01-01T00:00:00Z'
    );
