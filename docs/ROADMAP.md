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

**Goal:** Harden local data and ship project-scoped search. This phase does **not** introduce SQLite for the first time. Order is fixed by ADR-017–022.

### 4.1 Database Hardening

- [ ] Apply locked connection settings from ADR-021: `journal_mode = WAL`, `synchronous = FULL` (same on production and test connections).
- [ ] Keep SQLite default automatic checkpoint; do not add a custom checkpoint scheduler.
- [ ] Add startup / open-path `integrity_check` (hardening and crash-recovery detection). This is separate from Phase 4.3 restore-gate validation—do not duplicate restore switch logic here.
- [ ] Test database restart and migration behavior under WAL + FULL.
- [ ] Align test and production database-related configuration with ADR-021.

### 4.2 Unified Search

- [ ] Implement a unified Search API (ADR-017).
- [ ] Use SQLite `LIKE` for stage-one search (ADR-018).
- [ ] Search Chapter `title` / `content` and Knowledge Entry `name` / `summary` / `content`.
- [ ] Require `project_id` on every search; support optional Entry `type_id` / `tag_id` filters.
- [ ] Ship a unified search UI for writing and knowledge.

### 4.3 Backup & Restore

Design is locked by ADR-020 (runtime constraints) and ADR-022 (detailed design). No business-table Migration.

**Status:** Implementation complete; **pending final GUI acceptance** (do not treat Phase 4.3 as closed until the manual checklist below passes).

Acceptance targets:

- Manual Backup / Restore from Settings → Data only (no schedules, catalogs, or cloud sync).
- Backup: mutex-held `VACUUM INTO` into a same-directory temp file → `integrity_check` on that temp → no-clobber publish via `hard_link(temp, destination)` then `remove(temp)`. Never ordinary `rename` for publish (Windows rename may overwrite). If the destination already exists, publish fails and the existing file is left untouched. If the volume does not support hard links, fail closed—do **not** fall back to copy or overwrite rename. Never copy live main/WAL/SHM as the backup method.
- Restore: independent candidate validation (integrity + known `schema_migrations` as a **continuous prefix** of `MIGRATIONS`); staging upgrade proof without writing the user file; live safety copy; fallible connection close; WAL/SHM handling; same-directory staging/displaced replace; `open_and_migrate`; fail-back to safety copy; `DATABASE_UNAVAILABLE` if fail-back cannot reopen.
- Distinct user-visible outcomes: validation rejected; rolled back; unavailable.
- After successful restore: clear deep links and workspace selection, drop in-memory editor state by leaving Writing/Knowledge, and **remain on Settings**.

Implementation slices (code / automated tests — not GUI sign-off):

- [x] **4.3-B (docs):** ADR-022 + ARCHITECTURE / DATA_MODEL / ROADMAP alignment.
- [x] **4.3-C:** `Mutex<Option<Connection>>` + shared `lock_db` unavailable behavior; backup command (`VACUUM INTO`, temp verify, hard_link no-clobber publish).
- [x] **4.3-D:** Candidate validation + staging upgrade proof + restore switch, sidecar handling, safety-copy fail-back, unavailable state.
- [x] **4.3-E:** Settings → Data UI, native save/open dialogs, restore confirmation, busy state, post-success UI reset (Settings), error mapping, restore navigation lock.
- [x] Explicit error handling around backup, restore, integrity, close, and fail-back failures (`VALIDATION` / `IO` / `DATABASE` / `RESTORE_*` / `DATABASE_UNAVAILABLE`).
- [x] Restore-gate `integrity_check` and migration checks remain distinct from Phase 4.1 startup hardening checks.

Verification (keep these separate):

- [x] **Automated:** `cargo test --lib`, `npm run test`, `npm run typecheck`, `npm run build` covering backup, candidate validation, restore switch/rollback/unavailable, and frontend data-op helpers.
- [ ] **GUI manual acceptance:** real Save/Open cancel paths; Backup success/failure; Restore confirm cancel; validation / `RESTORE_ABORTED` / `RESTORE_ROLLED_BACK` / success cleanup; restore-busy navigation lock; Ping / Test SQLite still work. Phase 4.3 stays open until this checklist passes.

### 4.4 FTS5 Optimization

- [ ] Decide whether to implement FTS5 based on measured search performance (ADR-017).
- [ ] If proceeding: validate Chinese two-character, three-character, and mixed CJK/Latin queries (ADR-018).
- [ ] Keep business data and FTS index updates in the same SQLite transaction (ADR-019).
- [ ] Migration must backfill existing rows; provide index rebuild.
- [ ] Source tables remain the only source of truth; FTS is not authoritative.

### 4.5 Reliability Testing

- [ ] Autosave regression (failure and recovery paths). Treat as verification only; do not expand into a new autosave feature unless defects are found.
- [ ] Write-path transaction regression and relationship-cleanup regression.
- [ ] Database recovery / restore tests (including ADR-020 / ADR-022 fail-back and unavailable behavior).
- [ ] Large-project search tests.
- [ ] Sync docs only if implementation locks a detail already marked “not decided” elsewhere—do not re-open ADR-021 `synchronous`.

Deliverable:

A stable local-first writing and knowledge application with unified project search, backup/restore, and stronger integrity guarantees. FTS5 only if performance evidence justifies it.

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
