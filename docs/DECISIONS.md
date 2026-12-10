# Mnemo — Architecture Decisions

**Version:** 0.1  
**Status:** Phase 0 record

This file records choices that other documents depend on. Update it when a decision changes. Do not treat it as a backlog of features.

---

## ADR-001 — SQLite from Phase 0

**Decision:** Open a SQLite database and run migrations during Phase 0. Formal business data uses SQLite from the phase that introduces it (writing in Phase 2, knowledge in Phase 3). In-memory structures and temporary files must not replace persistence.

**Why:** The PRD requires local data that survives restart. Introducing SQLite only in Phase 4 would force a rewrite of writing and knowledge features.

**SQLite crate (resolved in ADR-011):** `rusqlite` with the `bundled` feature.

---

## ADR-002 — Tauri default directories

**Decision:** Repository root contains `src/` (React frontend) and `src-tauri/` (Rust backend). Do not nest `src-tauri` under `src/`.

**Why:** This matches `create-tauri-app` and keeps CLI paths, capabilities, and docs aligned.

---

## ADR-003 — Where logic lives

**Decision:** TypeScript `src/services/` only wraps Tauri `invoke`. Rust implements services, repositories, and all SQL.

**Why:** Product rules forbid SQL and arbitrary filesystem access in the UI. One place for validation and transactions avoids duplicated business rules.

---

## ADR-004 — MVP product boundary

**Decision:** MVP is a novel writing workspace plus a per-project knowledge base. Tabletop RPG campaign management, timelines, and cross-project knowledge sharing are out of scope.

**Why:** README previously mentioned RPG and timelines; the PRD targets novelists. A single boundary keeps Phase 2–3 small.

---

## ADR-005 — Knowledge types and project scope

**Decision:**

- `KnowledgeEntry.project_id` is required.
- Built-in knowledge types are global, read-only, `project_id` NULL.
- Custom knowledge types belong to one project.
- No cross-project knowledge sharing in the MVP.

**Why:** Entries must stay inside a book/project. Global built-in types avoid reseeding six types per project while still forbidding shared custom lore.

---

## ADR-006 — Search: LIKE then FTS5

**Decision:** Phase 2–3 search uses SQL `LIKE`. Phase 4 upgrades content search to SQLite FTS5.

**Why:** LIKE is enough to ship writing and knowledge search without extra schema. FTS5 is a reliability/quality upgrade, not a blocker for the editor.

---

## ADR-007 — AppSettings in SQLite from Phase 1

**Decision:** The settings page reads and writes SQLite. Do not use `localStorage` as the settings source of truth.

**Why:** One database simplifies backup and restart behavior. Phase 1 needs persistence before writing features exist.

---

## ADR-008 — Phase 4 is reliability, not first database

**Decision:** Phase 4 covers FTS5, backup, restore, autosave recovery, error handling around data, and integrity tests. It does not introduce the database or migrations.

**Why:** Avoids the Phase 2–3 throwaway storage trap described in ADR-001.

---

## ADR-009 — Chapter autosave

**Decision:** The editor holds a draft and dirty flag. After a short idle delay, and on chapter switch or app close, the UI invokes a Rust chapter-update command. The command writes `content`, `word_count`, and `updated_at` in one transaction. Failed saves keep the draft and surface an error. After success, the SQLite row is the source of truth.

**Why:** Matches “never lose user content silently” without a second storage system.

**Not decided here:** Exact debounce interval (an AppSettings value is allowed).

---

## ADR-010 — Polymorphic relationships

**Decision:** `Relationship` uses `source_type` / `source_id` and `target_type` / `target_id`. MVP types are `chapter` and `knowledge_entry`. Rust validates existence, allowed types, and same-project membership inside the write transaction. Deletes must not leave dangling relationship rows. `EntityTag` uses the same validation style.

**Why:** A single relationship table covers chapter↔knowledge and knowledge↔knowledge. SQLite cannot enforce polymorphic foreign keys, so the check belongs in RelationshipService.

**Superseded / completed by ADR-015:** free-text `relationship_type`, directed edges, uniqueness, self-link ban, redundant `project_id`, and delete cleanup.

---

## ADR-011 — rusqlite (bundled)

**Decision:** Use `rusqlite` with the `bundled` SQLite library. Do not use `sqlx` or `tauri-plugin-sql` for Phase 0.

**Why:** Tauri commands are synchronous. rusqlite keeps SQL in Rust repositories without an async runtime or extra Tauri plugin. The bundled feature avoids depending on a system SQLite DLL on Windows.

---

## ADR-012 — Phase 0 split

**Decision:** Phase 0 is delivered as 0.1 app shell, 0.2 invoke/commands, 0.3 SQLite, 0.4 project norms. Tailwind CSS and shadcn/ui wait until Phase 1.

**Why:** A runnable Windows window is the first acceptance target. UI libraries are not required to prove Tauri, IPC, or SQLite.

---

## ADR-013 — Command errors

**Decision:** Rust commands return `Result<T, CommandError>` with `{ code, message }`. The frontend `invokeCommand` wrapper converts failures into `AppError`. UI code does not call `invoke` directly.

**Why:** One error shape on both sides, and business logic stays out of React.

---

## ADR-014 — Entry-only tags (Phase 3.2)

**Decision:** Phase 3.2 persists tags with `tags` plus `knowledge_entry_tags` only. Do not introduce polymorphic `EntityTag` yet. Same-project membership is enforced with composite foreign keys (`UNIQUE (id, project_id)` on parents; junction carries `project_id`). Deleting a tag or knowledge entry cascades junction rows. Tag names are unique per project, case-sensitive, trimmed only.

**Why:** Entry tagging and filter-by-tag are the Phase 3.2 product slice. A dedicated junction table gets real SQLite FKs (unlike polymorphic `entity_type` / `entity_id`). Chapter tagging and a shared EntityTag model can wait until a later slice needs them.

**Not decided here:** Tag colors/icons/hierarchy, cross-project sharing, AI auto-tagging, or when to generalize to polymorphic EntityTag.

---

## ADR-015 — Relationship rules (Phase 3.3)

**Decision:** Keep ADR-010’s single polymorphic `relationships` table. Phase 3.3 locks the open details as follows:

- Store a redundant `project_id` (FK to `projects`) for scoped lists and archive guards; Service still verifies both endpoints belong to that project.
- Relationships are directed; do not auto-create the reverse edge.
- Forbid self-links (`same type and same id` on both ends); enforced in SQLite CHECK and again in Service.
- `relationship_type` is free text (trimmed, non-empty), not a closed enum in MVP.
- Uniqueness is `(source_type, source_id, target_type, target_id, relationship_type)` so the same pair may hold different types.
- Do not put ordinary FKs on polymorphic `source_id` / `target_id`.
- On chapter or knowledge entry delete, remove dependent relationship rows in the same write transaction (preview may report counts). Prefer cleanup over blocking delete.

**Why:** Fills ADR-010 gaps without splitting into typed junction tables. Matches Tag’s “delete cleans associations” UX while keeping polymorphic endpoints under Rust validation.

**Not decided here:** Suggested UI label catalogs, undirected/symmetric relationship modes, or relationship graph visualization.

---

## ADR-016 — Custom fields minimal dynamic form (Phase 3.4)

**Decision:** Phase 3.4 ships a **minimal dynamic form** on top of existing `KnowledgeType.schema` and `KnowledgeEntry.custom_fields` TEXT columns.

Scope:

- Only **custom** knowledge types (`is_builtin = false`) may define and edit a field schema. Built-in types stay global and read-only per ADR-005; users cannot configure their `schema`.
- Allowed field types: `text`, `textarea`, `number`, `boolean` only.
- No new database tables, no new migration, no new Tauri commands. Reuse create/update knowledge-type and knowledge-entry commands.
- `schema` JSON shape: root object with a `fields` array of `{ key, label, type }`. Empty schema is `{"fields": []}`; legacy `{}` means no custom fields.
- `custom_fields` is a JSON object keyed by field `key`. Missing keys mean unset (do not invent defaults).
- Entry save **merges**: values for keys in the current schema come from the form; keys outside the current schema are retained. Deleting a schema field does **not** delete the corresponding `custom_fields` key. Renaming `label` does not change `key`. Changing `type` does not auto-convert or delete stored values.
- UI must not drop undisplayed orphan keys on save. JSON parse failure must not silently rewrite storage to `{}`.
- Archived projects remain read-only for schema and entry edits.

**Why:** PRD/ROADMAP call for custom fields without requiring a full form engine. Passthrough-only leaves no user-visible value; a four-type schema on custom types matches worldbuilding needs while preserving ADR-005 and existing columns.

**Not decided here:** Required fields, default values, field dependencies, grouping, select/date/rich-text types, orphan-key purge UI, or seeding non-empty schemas on built-in types.
