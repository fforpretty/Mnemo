# Mnemo — Software Architecture

**Version:** 0.2  
**Status:** Aligned with architecture review

## 1. Architecture Overview

Mnemo uses a local-first desktop architecture.

The application separates the user interface, business logic, data access, and AI integration into independent layers.

The goal is to keep the codebase maintainable, testable, and small enough for an individual-writer MVP.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Desktop framework | Tauri 2 |
| Frontend | React |
| Language | TypeScript (strict) |
| Build tool | Vite |
| UI styling | Tailwind CSS |
| UI components | shadcn/ui |
| Backend | Rust |
| Database | SQLite |
| Text format | Markdown |
| Phase 2–3 search | SQLite `LIKE` domain search (planned / still to complete per ROADMAP) |
| Phase 4.2 search | Unified Search API on SQLite `LIKE` |
| Optional later search | SQLite FTS5 (Phase 4.4, only if performance requires it) |
| Version control | Git |

Do not add extra infrastructure for hypothetical future needs.

## 3. High-Level Architecture

### 3.1 Presentation Layer (React, `src/`)

Responsible for:

- Application layout
- Navigation
- Editors
- Dialogs and forms
- User interactions
- Displaying application state

The presentation layer must not contain SQL, filesystem access, or business rules.

TypeScript modules under `src/services/` only wrap Tauri `invoke` calls. They map arguments and results to frontend types and surface errors. They must not implement use cases or persistence.

### 3.2 Application / Service Layer (Rust, `src-tauri/`)

Responsible for application use cases.

Examples:

- ProjectService
- ChapterService
- KnowledgeService
- RelationshipService
- SearchService
- SettingsService
- BackupService
- AIService (Phase 5)

Services are invoked through Tauri commands. They coordinate validation, transactions, and repository calls.

### 3.3 Data Access Layer (Rust, `src-tauri/`)

Responsible for:

- Database connections
- SQL queries
- Data mapping
- Database migrations
- Transaction management

All SQL stays in repositories (or equivalent data-access modules) in Rust.

SQLite is initialized in Phase 0: open a database file in the application data directory and run migrations on startup. Formal business tables are added in the phase that introduces those features. Repositories write those tables directly. In-memory collections or throwaway files must not stand in for persistence.

Connection management (Phase 4.1 / 4.3):

- Production open path configures `foreign_keys`, `synchronous = FULL`, and `journal_mode = WAL`, then migrates and runs startup `integrity_check` (ADR-021).
- Managed state holds at most one live business connection behind a mutex. Phase 4.3 uses `Mutex<Option<Connection>>` (ADR-022) so restore can clear the connection and so a failed fail-back can leave the database **unavailable** without pretending a live handle exists.
- Commands obtain the connection through a shared lock helper. `None` means fail closed (`DATABASE_UNAVAILABLE`), not open a side channel.

Backup and restore (Phase 4.3, ADR-020 + ADR-022) live in a Backup/Restore service invoked by Tauri commands—not in React:

- **Backup:** mutex-held `VACUUM INTO` to a same-directory temp file, `integrity_check` on that snapshot, then no-clobber publish via `hard_link(temp, destination)` + `remove(temp)` (not ordinary `fs::rename`, which can overwrite on Windows). Destination must not already exist; hard-link-unsupported volumes fail closed (no copy / overwrite-rename fallback). Never copy the live main file or WAL/SHM as the backup method. Final path comes from a native save dialog.
- **Restore:** validate the candidate without writing that file (RO snapshot into app-owned staging; `schema_migrations` must be a continuous prefix of known `MIGRATIONS`); prove upgrades on staging only; take a safety `VACUUM INTO` of the live DB; exclusive close via fallible `Connection::close()`; clear live WAL/SHM; same-directory staging/displaced replace of the live main file; `open_and_migrate` again. On switch failure, restore the safety copy and reopen. If reopen/fail-back fails, leave `None` and report unavailable—never silent data loss.
- Settings → Data is the UI entry; restore requires confirmation. Leave-guard runs when leaving Writing/Knowledge (not again on Restore click). On success, clear deep links / workspace selection and **stay on Settings**.

### 3.4 AI Integration Layer (Rust, Phase 5)

AI functionality should be independent of the specific model provider.

Proposed responsibilities:

- AI provider configuration
- Model requests
- Context construction
- Retrieval of relevant project information
- Response processing
- Confirmation before modifying user data

## 4. Data Storage Strategy

SQLite is the only structured store for application and business data.

It stores:

- Projects, volumes, chapters
- Knowledge types and knowledge entries
- Relationships
- Tags
- Application settings
- AI configuration metadata (when AI is introduced)

Markdown chapter content is stored in the chapter row (`content`) so saves, backups, and consistency stay in one database.

AppSettings are persisted in SQLite from Phase 1. Chapter and project records are persisted from Phase 2. Knowledge records are persisted from Phase 3.

## 5. Chapter Autosave

Autosave is a ChapterService use case, not an editor-only behavior.

Basic mechanism:

1. The editor keeps a local draft and a dirty flag.
2. After the user stops typing for a short delay, the frontend calls the chapter-update command.
3. The same command runs when the user switches chapter, switches project, or the window is closing.
4. Rust updates `content`, `word_count`, and `updated_at` in a single transaction.
5. The UI shows saving / saved / failed. A failed save keeps the draft and reports the error.
6. The database row is the source of truth after a successful save.

Do not keep a second unofficial store (memory cache, temp files) as the only copy of chapter text.

Phase 4 hardens this path (WAL/synchronous, backup, restore, crash/error handling, integrity checks) per ADR-020–022 and ROADMAP 4.1 / 4.3 / 4.5. It does not introduce SQLite.

## 6. Search Architecture

Phase 2–3: domain search with SQL `LIKE` where those phases implement it (writing content; knowledge search/filter).

Phase 4.2: unify into a project-scoped Search API on `LIKE` (ADR-017, ADR-018):

- Chapter titles and content
- Knowledge entry names, summaries, and content
- Every query requires `project_id`; Entry search may optionally filter by `type_id` and `tag_id`

MVP Chinese search stays on `LIKE` without a third-party segmenter. Do not treat `unicode61` or trigram as a drop-in Chinese replacement for `LIKE`.

Phase 4.4 (optional): FTS5 only after measured performance need. If introduced, index updates share the business write transaction; migrations backfill; rebuild is required; source tables remain the source of truth (ADR-019).

Vector and semantic search are not MVP.

## 7. Relationship Integrity (Rust)

`Relationship` is polymorphic (`source_type` + `source_id`, `target_type` + `target_id`). SQLite foreign keys cannot enforce those references, so RelationshipService must.

Before insert or update, Rust must:

- Allow only known entity types (MVP: `chapter`, `knowledge_entry`).
- Load the source and target rows and reject missing IDs.
- Require both ends to belong to the same project.
- If a knowledge type is involved, the entry’s type must exist (built-in global or custom type for that project).
- Reject cycles only where the product forbids them (chapter parent hierarchy is separate; relationship graphs may be cyclic unless a specific type says otherwise).

On delete of a chapter or knowledge entry, dependent relationship rows must be removed or the delete must be rejected—never leave dangling IDs.

These checks run in the same transaction as the write.

## 8. Knowledge Custom Fields (Phase 3.4)

Custom fields use the existing `KnowledgeType.schema` and `KnowledgeEntry.custom_fields` columns. Formal JSON shapes and retention rules are in `DATA_MODEL.md` and ADR-016.

### Responsibilities

| Layer | Responsibility |
|---|---|
| Presentation (React) | Schema editor for **custom** types only; render entry controls from `schema.fields`; build merged `custom_fields` on save; never drop orphan keys; never replace unreadable JSON with `{}` without an explicit user action. |
| TypeScript `src/services/` | Invoke wrappers only; pass `schema` / `custom_fields` strings through. |
| Rust services | Own validation of schema / custom_fields JSON when writes are accepted (object root; schema field list rules; reject invalid writes). Coordinate with project writable / archive guards. Reuse existing knowledge-type and knowledge-entry commands—**no new Tauri commands**. |
| Repositories | Opaque TEXT read/write of the two columns; no SQL interpretation of JSON. |

### Data flow

1. User edits a custom type’s field list → UI produces canonical schema JSON → existing update/create custom-type command → Service validates → repository stores `schema`.
2. User opens an entry → load entry + resolve type schema → UI renders fields for keys in `schema.fields` (built-in or empty schema → no custom-field controls).
3. User saves entry → UI merges form values for schema-managed keys with any pre-existing keys outside the schema → existing update-entry command → Service validates → repository stores `custom_fields`.

### Out of scope for this architecture slice

Required-field engines, defaults, dependencies, extra field types, automatic orphan purge, editing built-in type schemas, new tables/migrations/commands.

## 9. Project Structure

Use the Tauri default layout. Frontend lives in `src/`. Rust backend lives in `src-tauri/` at the repository root.

```text
mnemo/
├── .github/
├── .cursor/
│   └── rules/
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── ROADMAP.md
│   └── DECISIONS.md
├── src/
│   ├── components/
│   ├── features/
│   ├── layouts/
│   ├── pages/
│   ├── hooks/
│   ├── services/      # Tauri invoke wrappers only
│   ├── types/
│   └── utils/
├── src-tauri/
│   ├── src/           # commands, services, repositories
│   ├── migrations/
│   ├── capabilities/
│   └── Cargo.toml
├── tests/
├── README.md
├── LICENSE
└── .gitignore
```

## 10. Architecture Rules

- Keep UI components focused and reusable.
- Put business logic in Rust services, not in React.
- Put SQL in Rust repositories, not in the frontend.
- TypeScript `services` only wrap `invoke`.
- Use UUIDs for persistent entity identifiers.
- Use database migrations for schema changes.
- Initialize SQLite and migrations in Phase 0.
- Avoid unnecessary dependencies.
- Handle errors explicitly.
- Never silently discard user data.
- Keep AI providers replaceable.
- Do not introduce cloud dependencies into core local functionality.

## 11. Security and Privacy

- User writing data should remain local by default.
- API keys must not be committed to Git.
- AI requests should only send the context required for the operation.
- AI data transmission should be transparent to the user.
- File system access should be restricted to necessary application capabilities.
- Backup and restore operations must be handled safely (ADR-020, ADR-022): consistent snapshots, validated candidates, safety-copy fail-back, and an explicit unavailable state if fail-back cannot reopen the database.

## 12. Future Architecture Considerations

Potential future capabilities:

- Cloud synchronization
- Local AI models
- Plugin system
- Cross-platform desktop support
- Semantic search
- File-based Markdown storage
- Cross-project knowledge sharing

These must not complicate the MVP.
