# OPALUS — Data Model

**Version:** 0.3  
**Status:** Aligned through Phase 5 AI metadata; Phase 7 Agent persistence stance (in-memory Global Session/Journal; no chat tables until 7-I; 7-C-B4)

## 1. Overview

OPALUS uses SQLite as its primary structured data store.

The data model is designed around two major domains:

1. Writing Management
2. Knowledge Management

Both domains belong to the same local workspace and can be connected through explicit relationships.

There is no in-memory or temporary substitute for these tables. Schema changes go through migrations. The database connection and migration runner exist from Phase 0. Business tables are created in the phase that ships the corresponding feature.

The MVP does not include timeline, campaign, or cross-project knowledge entities.

## 2. Core Entities

### 2.1 Project

Represents an independent writing project.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| name | TEXT | Project name |
| description | TEXT | Project description |
| status | TEXT | Project status |
| created_at | DATETIME | Creation time |
| updated_at | DATETIME | Last modification time |

A project can contain multiple volumes and knowledge entries.

### 2.2 Volume

Represents a volume or major section within a project.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| project_id | UUID | Parent project |
| title | TEXT | Volume title |
| description | TEXT | Description |
| sort_order | INTEGER | Display order |
| created_at | DATETIME | Creation time |
| updated_at | DATETIME | Last modification time |

A volume belongs to one project and contains multiple chapters.

### 2.3 Chapter

Represents a chapter or nested writing section.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| project_id | UUID | Parent project |
| volume_id | UUID | Parent volume |
| parent_id | UUID | Parent chapter, nullable |
| title | TEXT | Chapter title |
| content | TEXT | Markdown content |
| sort_order | INTEGER | Display order |
| status | TEXT | Draft / In Progress / Completed |
| word_count | INTEGER | Word count |
| created_at | DATETIME | Creation time |
| updated_at | DATETIME | Last modification time |

The parent_id field supports hierarchical chapters with multiple nesting levels.

Chapter content is stored as Markdown in `content`. Autosave updates `content`, `word_count`, and `updated_at` in one transaction. Nested chapters must belong to the same project and volume as their parent. `parent_id` must not form a cycle.

### 2.4 KnowledgeType

Defines the types of knowledge entries.

Built-in types (global, read-only):

- Character
- Location
- Event
- Object
- Organization
- World Rule

Built-in types are seeded by the application. They have `is_builtin = true` and `project_id` NULL. Users cannot update or delete them.

Custom types belong to one project: `is_builtin = false` and `project_id` required.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| project_id | UUID | NULL for built-in types; required for custom types |
| name | TEXT | Type name |
| description | TEXT | Type description |
| is_builtin | BOOLEAN | Built-in type flag |
| schema | TEXT | JSON custom field definitions (see below) |
| created_at | DATETIME | Creation time |

#### KnowledgeType.schema

`schema` is a JSON object stored as TEXT. Only **custom** types may be given a non-empty field list by users. Built-in types remain read-only; their seeded `schema` stays unused for user configuration (`{}` means no custom fields).

Canonical empty schema: `{"fields": []}`. Legacy `{}` is treated as no custom fields (compatible with early seeds and creates).

Minimal shape:

```json
{
  "fields": [
    { "key": "age", "label": "Age", "type": "number" },
    { "key": "occupation", "label": "Occupation", "type": "text" },
    { "key": "personality", "label": "Personality", "type": "textarea" },
    { "key": "is_alive", "label": "Is Alive", "type": "boolean" }
  ]
}
```

Rules:

- Root must be a JSON object; `fields` must be an array.
- Each field requires `key`, `label`, and `type`.
- `key` is the stable identifier, unique within one schema; once created it must not be renamed in place.
- `label` is non-empty and may change without affecting stored entry values.
- `type` is only `text`, `textarea`, `number`, or `boolean`.
- Array order is the UI display order.
- No required flags, defaults, dependencies, conditional visibility, or field groups in MVP.
- Removing a field from `fields` does not cascade into entry `custom_fields` data.

Phase 3.4 does not add tables or migrations for schema; the existing column is enough (ADR-016).

### 2.5 KnowledgeEntry

Represents a structured knowledge record. **Every entry must have a `project_id`.** Entries are never global and are not shared across projects.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| project_id | UUID | Parent project (required) |
| type_id | UUID | Knowledge type |
| name | TEXT | Entry name |
| summary | TEXT | Short description |
| content | TEXT | Main content |
| custom_fields | TEXT | JSON object of custom field values (see below) |
| created_at | DATETIME | Creation time |
| updated_at | DATETIME | Last modification time |

`type_id` must reference a built-in type or a custom type whose `project_id` matches the entry’s `project_id`.

#### KnowledgeEntry.custom_fields

`custom_fields` is a JSON object stored as TEXT. Keys match `schema.fields[].key`. Example:

```json
{
  "age": 25,
  "occupation": "Knight",
  "personality": "Quiet and cautious",
  "is_alive": true
}
```

Rules:

- Legacy `{}` is an empty object (no values set).
- A missing key means the field is unset; do not invent defaults on load or save.
- Value JSON types: `text` / `textarea` → string; `number` → number; `boolean` → boolean.
- Entry updates **merge**: form values overwrite keys managed by the current type schema; keys not in that schema must be retained.
- Deleting a schema field does not delete the orphan key in `custom_fields`.
- Changing a field’s `type` does not auto-convert or delete the stored value; UI must not silently clear incompatible values.
- Parse failure of existing JSON must not silently rewrite the column to `{}`.
- No new column or migration in Phase 3.4 (ADR-016).

Examples:

- Character: A protagonist or supporting character.
- Location: A city, country, or fictional region.
- Event: A historical or ongoing event.
- Object: An important item or artifact.
- Organization: A faction, guild, or institution.
- World Rule: A rule governing the fictional world.

### 2.6 Relationship

Connects knowledge entries and writing content in a single polymorphic table.

Fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary identifier |
| project_id | UUID | Redundant project scope (must match both endpoints) |
| source_type | TEXT | Source entity type |
| source_id | UUID | Source entity ID |
| target_type | TEXT | Target entity type |
| target_id | UUID | Target entity ID |
| relationship_type | TEXT | Free-text classification (trimmed, non-empty) |
| description | TEXT | Optional relationship description |
| created_at | DATETIME | Creation time |

MVP allowed `source_type` / `target_type` values: `chapter`, `knowledge_entry`.

Rules:

- Relationships are **directed** (`source → target`). The reverse direction is a separate row if needed; nothing is auto-mirrored.
- Self-links are forbidden (`source_type = target_type` and `source_id = target_id`).
- Uniqueness: `(source_type, source_id, target_type, target_id, relationship_type)` — the same pair may hold different `relationship_type` values.
- `project_id` is denormalized for listing and project guards. SQLite enforces `project_id → projects`. Rust RelationshipService must still verify both endpoints exist, belong to that project, and use allowed types. Polymorphic `source_id` / `target_id` have no ordinary foreign keys.
- Deleting a chapter or knowledge entry must remove dependent relationship rows in the **same write transaction** (implemented in service delete paths, not by polymorphic FKs).

Examples:

- Chapter → Character: mentions
- Chapter → Location: takes_place_in
- Character → Location: lives_in
- Character → Character: related_to
- Event → Character: involves

See ADR-010 and ADR-015.

## 3. Additional Entities

### 3.1 Tag

Stores reusable tags scoped to a project.

Fields:

- id
- project_id
- name
- created_at

Tag names are unique within a project (case-sensitive after trim). Tags are not shared across projects.

### 3.2 KnowledgeEntryTag

Connects a project-scoped tag with a knowledge entry in the **same** project.

Fields:

- entry_id
- tag_id
- project_id
- created_at

SQLite enforces same-project membership with composite foreign keys:

- `(tag_id, project_id)` → `tags (id, project_id)`
- `(entry_id, project_id)` → `knowledge_entries (id, project_id)`

Deleting a tag or an entry cascades to remove association rows.

**Deferred:** Polymorphic `EntityTag` (`entity_type` / `entity_id`) for chapters and other entities. See ADR-014.

### 3.3 AppSettings

**Status:** Specified for Phase 1; **table not migrated yet.** Settings page UI exists with disabled theme / language / autosave controls. Preferences do not yet persist in SQLite or survive restart.

Planned examples (when implemented):

- Theme
- Language
- Editor preferences
- Autosave delay
- Default workspace

Settings are application-scoped, not project-scoped.

### 3.4 AIProviderConfig (`ai_provider_configs`)

**Status:** Migrated and in use (Phase 5.2; ADR-023/024). Migration `0007_ai_provider_configs`.

Stores **non-secret** AI provider configuration metadata in SQLite. Independent of AppSettings (AppSettings remains unimplemented and is not a prerequisite).

Columns (match `0007_ai_provider_configs.sql`):

- `id` (UUID; also the OS credential account name)
- `display_name`
- `base_url`
- `model`
- `enabled` (MVP ask-path uses at most one enabled row; unique partial index enforces singleton)
- `created_at` / `updated_at`

There is no separate `credential_ref` column; the row `id` is the credential account key.

**Not stored in this table:** API keys, bearer tokens, temperature, max tokens (code defaults for MVP).

**API keys:** OS credential store (Windows Credential Manager via Rust `keyring` with `windows-native`)—see ADR-024. Must not appear in public config files, Git, frontend responses, or ordinary business-table plaintext. Frontend DTOs expose `has_credential` only.

**Out of MVP schema:** `AIConversation` / `AIMessage` persistence. Ask AI keeps answers in ephemeral UI state only.

**Phase 7 stance (ADR-029; amended 7-C-B4):** Agent `Session` / `Task` / `ExecutionJournal` are **in-memory** for the live task. Session is **application-level (Global)** with an **optional** bound project id—not “one SQLite conversation per project”. Phase **7-I** adds a minimal persisted Global Session (below). `AIConversation` / `AIMessage` normalized chat tables remain Future Extensions; `agent_sessions` is intentionally a single JSON-blob row, not a per-project conversation table.

### 3.5 AgentSession (`agent_sessions`)

**Status:** Migrated and in use (Phase 7-I; ADR-029). Migration `0009_agent_sessions`.

Persists the **single Global Agent session** across process restarts. SQLite is **not** the source of truth for business entities; the row stores runtime-owned JSON.

Columns (match `0009_agent_sessions.sql`):

- `id` (text primary key; the single logical row is `'global'`)
- `bound_project_id` (nullable — Global Session may have no bound project)
- `messages_json` (OpenAI-shaped working messages; opaque to SQL)
- `journal_json` (serialized `JournalEntry[]` for “what ran” / history)
- `updated_at`

Written best-effort after each task completes or pauses for confirmation. Read via `agent_load_persisted_session`; cleared via `agent_clear_persisted_session`.

## 4. Entity Relationships

```text
AppSettings (application-scoped)

Built-in KnowledgeType (global, read-only)

Project
 ├── Volume
 │    └── Chapter
 │         └── Nested Chapter
 │
 ├── Custom KnowledgeType
 ├── KnowledgeEntry (always project-scoped; type is built-in or custom)
 ├── Tag
 ├── KnowledgeEntryTag (entry ↔ tag, same project)
 └── (no cross-project knowledge)

Chapter
   └── Relationship
          └── KnowledgeEntry

KnowledgeEntry
 ├── Relationship
 │      └── KnowledgeEntry
 └── KnowledgeEntryTag
        └── Tag
```

## 5. Data Integrity Rules

- Every entity must have a unique UUID.
- A volume must belong to a valid project.
- A chapter must belong to a valid project and volume.
- Nested chapters must not form circular parent relationships.
- Knowledge entries must have a project_id and a valid type_id.
- Custom knowledge types must belong to a project; built-in types must not.
- Built-in knowledge types cannot be created, updated, or deleted by users (including their `schema`).
- Custom-type `schema` and entry `custom_fields` follow ADR-016 merge and orphan-retention rules; UI saves must not drop undisplayed keys.
- Relationships must reference existing entities in the same project; `project_id` on the row is redundant and must stay consistent.
- Relationship rows are directed; self-links are forbidden; duplicates of the same endpoints and `relationship_type` are forbidden.
- Knowledge entry tags must reference a tag and entry in the same project (composite FK).
- Polymorphic associations (Relationship; future EntityTag) are validated in Rust inside the write transaction.
- Deletion must handle dependent records safely (tag/entry tag links cascade via FK; relationship rows are cleaned in the chapter/entry delete transaction).
- Database changes must use migrations.
- Important write operations should use transactions.

## 6. Data Scope

The initial version is project-oriented.

Each project has its own writing content, custom types, tags, and knowledge entries.

Built-in knowledge types and application settings exist outside individual projects.

Cross-project knowledge sharing is not supported in the MVP.

## 7. Persistence Timing

| Data | First persisted |
|---|---|
| SQLite file + migration runner | Phase 0 |
| AppSettings | Phase 1 (**not migrated yet**; UI stub only) |
| Project, Volume, Chapter | Phase 2 |
| KnowledgeType, KnowledgeEntry, Relationship, Tag | Phase 3 |
| Backup / restore; unified `LIKE` search | Phase 4 (complete; FTS5 deferred — ADR-017–022) |
| AIProviderConfig metadata (`ai_provider_configs`) | Phase 5.2 (Migration `0007`; ADR-023/024) |
| Global Agent session (`agent_sessions`) | Phase 7-I (Migration `0009`; ADR-029) |
| API keys | Phase 5.2 OS credential store (not SQLite plaintext — ADR-024) |
| AI ask answers / chat history | Not persisted in MVP (ephemeral Global Agent UI state; `AIConversation` / `AIMessage` only if Phase 7-I + schema ADR) |
| Agent Session / Task / Journal | In-memory Global Session (+ optional bound project) through Phase 7-H (ADR-029); not SQLite rows |
| Chapter body Agent apply | No new table in 7-B; optional future `WritingVersion` only with evidence (ADR-031) |

Phase 4.3 backup and restore (ADR-020, ADR-022) operate on the existing SQLite file and `schema_migrations` bookkeeping only. They **do not** add business tables or a new Migration version for backup metadata. Safety copies and staging files are filesystem artifacts outside the schema. Restore candidate acceptance requires applied migrations to be a non-empty **continuous prefix** of the known `MIGRATIONS` list (code order); the user candidate file is never migrated in place.

## 8. Future Extensions

Potential future entities:

- WritingVersion
- ResearchNote
- Attachment
- AIConversation
- AIMessage
- CharacterTimeline
- KnowledgeRevision
- Workspace

These should only be introduced when required by actual product functionality. They are not MVP.
