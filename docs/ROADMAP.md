# Mnemo — Development Roadmap

**Version:** 0.2  
**Status:** Aligned with architecture review

## Development Philosophy

Mnemo will be developed incrementally.

The priority is to build a stable local-first novel writing and knowledge workspace before introducing AI.

Each phase should produce a usable and testable result.

Avoid implementing too many features simultaneously.

SQLite is opened and migrated from Phase 0. From Phase 2 onward, all formal business data is written to SQLite. Do not use in-memory or temporary storage as a stand-in.

---

## Phase 0 — Project Foundation

**Goal:** Establish the development environment, application structure, and database bootstrap.

Phase 0 is split into four acceptance targets. Tailwind CSS and shadcn/ui are deferred to Phase 1.

### 0.1 Project initialization

- [x] Initialize Tauri 2 with `src/` (React) and `src-tauri/` (Rust) at the repository root.
- [x] Configure React, TypeScript (strict), and Vite.
- [x] Establish frontend folders (`components`, `features`, `layouts`, `pages`, `hooks`, `services`, `types`, `utils`).
- [x] Create the initial application window.

### 0.2 Frontend–backend communication

- [x] Add Rust Tauri commands.
- [x] Wrap `invoke` in TypeScript `services`.
- [x] Use a shared `{ code, message }` error shape.

### 0.3 SQLite initialization

- [x] Use rusqlite (bundled) as the SQLite library.
- [x] Open a SQLite database in the app data directory on startup.
- [x] Run SQL migrations from `src-tauri/migrations`.
- [x] Provide a write/read health command (no writing-domain tables yet).

### 0.4 Project norms

- [x] Cursor rules in `.cursor/rules/`.
- [x] `docs/DECISIONS.md`.
- [x] Git ignore rules for Node, Rust, and local data.
- [x] Keep documentation and source layout aligned.

Other:

- [x] Create GitHub repository (remote exists; push depends on GitHub access).
- [x] Verify Windows `npm run tauri dev` on this machine.

Deliverable:

A runnable desktop application with a basic interface, a live SQLite connection, and a working migration mechanism. No writing or knowledge business tables are required yet.

## Phase 1 — Application Shell

**Goal:** Build the basic application layout and navigation.

Tasks:

- [ ] Design main application layout.
- [ ] Implement sidebar navigation.
- [ ] Implement workspace area.
- [ ] Implement settings page.
- [ ] Persist AppSettings in SQLite (theme, language, editor/autosave preferences as needed).
- [ ] Implement reusable dialogs and forms.
- [ ] Establish global UI state (not a substitute for database state).
- [ ] Create basic empty states and loading states.

Deliverable:

A navigable desktop application with a UI shell and settings that survive restart.

## Phase 2 — Writing Management

**Goal:** Implement the core writing workflow on SQLite.

Tasks:

- [ ] Add migrations for Project, Volume, and Chapter.
- [ ] Create and manage projects in SQLite.
- [ ] Create and manage volumes in SQLite.
- [ ] Create and manage chapters in SQLite.
- [ ] Support hierarchical chapter organization with cycle checks in Rust.
- [ ] Integrate a Markdown editor.
- [ ] Implement chapter autosave (debounce while typing; save on chapter switch and app close; transaction updates `content`, `word_count`, `updated_at`).
- [ ] Implement word count.
- [ ] Implement chapter status.
- [ ] Implement project progress display.
- [ ] Implement writing content search with SQL `LIKE`.

Deliverable:

Users can create a project, organize chapters, write Markdown, and reopen the app without losing data. All of that data lives in SQLite.

## Phase 3 — Knowledge Base

**Goal:** Build the structured knowledge management system on SQLite.

Tasks:

- [ ] Add migrations for KnowledgeType, KnowledgeEntry, Relationship, Tag, and EntityTag.
- [ ] Seed built-in knowledge types as global read-only rows.
- [ ] Implement custom knowledge types scoped to a project.
- [ ] Create and edit knowledge entries (required `project_id`).
- [ ] Phase 3.4 — Support custom fields (ADR-016, minimal dynamic form):
  - Custom KnowledgeTypes only: edit `schema.fields` with types `text` | `textarea` | `number` | `boolean`.
  - Entry UI renders and saves `custom_fields` from the type schema using merge + orphan-key retention.
  - Built-in types stay read-only (no user-configurable schema); no new tables, migrations, or Tauri commands.
  - Done when a user can define fields on a custom type, edit values on entries of that type, reload without losing orphan keys, and never silently overwrite JSON with `{}` on parse failure.
- [ ] Implement tags.
- [ ] Implement knowledge search and filtering with SQL `LIKE`.
- [ ] Implement knowledge entry details.
- [ ] Implement relationships between knowledge entries.
- [ ] Link chapters with knowledge entries.
- [ ] Enforce polymorphic relationship (and tag) integrity in Rust inside write transactions.

Deliverable:

Users can manage worldbuilding for a project and connect it with chapters. Entries are not shared across projects.

## Phase 4 — Data Reliability

**Goal:** Harden local data. This phase does **not** introduce SQLite for the first time.

Tasks:

- [ ] Upgrade content search to SQLite FTS5.
- [ ] Review and strengthen transaction usage on write paths.
- [ ] Improve autosave failure handling and recovery after crashes.
- [ ] Implement manual backup.
- [ ] Implement data restoration.
- [ ] Add explicit error handling around backup, restore, and integrity failures.
- [ ] Test application restart and data integrity (including relationship cleanup).

Deliverable:

A stable local-first writing and knowledge application with backup, restore, and stronger integrity guarantees.

## Phase 5 — AI Assistant

**Goal:** Introduce AI capabilities based on the user's own materials.

Tasks:

- [ ] Implement AI provider configuration.
- [ ] Support API-compatible AI providers.
- [ ] Implement AI request and response handling.
- [ ] Build project context retrieval.
- [ ] Allow AI to search chapters and knowledge entries.
- [ ] Implement context-aware question answering.
- [ ] Implement chapter summarization.
- [ ] Implement knowledge extraction suggestions.
- [ ] Implement consistency checking.
- [ ] Require user confirmation before modifying existing data.

Deliverable:

An AI assistant that can understand and work with the user's writing and knowledge base.

## Phase 6 — Polish and Release

**Goal:** Prepare the application for public release.

Tasks:

- [ ] Improve UI consistency.
- [ ] Improve keyboard shortcuts.
- [ ] Improve editor experience.
- [ ] Add application logging where it helps diagnosis.
- [ ] Test large writing projects.
- [ ] Test database migration and backup recovery.
- [ ] Test application packaging.
- [ ] Write user documentation.
- [ ] Prepare GitHub release.
- [ ] Publish initial version.

Deliverable:

Mnemo 1.0 — A usable open-source novel writing and knowledge workspace.

---

## Future Development

The following features are not part of the initial MVP:

- Cloud accounts and synchronization.
- Multi-device access.
- Collaborative writing.
- Plugin system.
- Local AI model integration.
- Semantic and vector search.
- Cross-project knowledge sharing.
- macOS and Linux support.
- Tabletop RPG campaign management.
- Timeline or chronology modules.

These features should be evaluated after the core application is stable.

## Development Rules

- Implement one focused feature at a time.
- Keep each feature independently testable.
- Persist formal business data in SQLite when the feature ships.
- Commit completed work to Git.
- Update documentation when architecture or data models change.
- Record significant choices in `docs/DECISIONS.md`.
- Avoid premature abstraction.
- Do not introduce unnecessary infrastructure.
- Prioritize data safety and user ownership.
