CREATE TABLE volumes (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (id, project_id)
);

CREATE INDEX idx_volumes_project_sort ON volumes (project_id, sort_order);

CREATE TABLE chapters (
    id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    volume_id TEXT NOT NULL,
    parent_id TEXT,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    word_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (id, project_id, volume_id),
    FOREIGN KEY (volume_id, project_id)
        REFERENCES volumes (id, project_id)
        ON DELETE CASCADE,
    FOREIGN KEY (parent_id, project_id, volume_id)
        REFERENCES chapters (id, project_id, volume_id)
        ON DELETE CASCADE
);

CREATE INDEX idx_chapters_volume_parent_sort
    ON chapters (volume_id, parent_id, sort_order);

CREATE INDEX idx_chapters_project ON chapters (project_id);
