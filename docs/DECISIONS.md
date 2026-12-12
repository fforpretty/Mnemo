# Mnemo — Architecture Decisions

**Version:** 0.3  
**Status:** Through Phase 5.4 (AI MVP); UI contract ADR-027 (Minimal Swiss Workbench)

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

**Decision:** Phase 2–3 search uses SQL `LIKE`. Phase 4 first ships a unified Search API on `LIKE`. FTS5 is only an optional performance optimization; whether to implement it depends on measured search performance.

**Why:** LIKE is enough to ship writing and knowledge search without extra schema. FTS5 can improve large-project retrieval later, but it is not a prerequisite for baseline search or for Phase 4 reliability work.

**Clarified by ADR-017 / ADR-018 / ADR-019:** Unified API coverage, Chinese MVP `LIKE` strategy, and FTS index-consistency rules (if FTS5 is introduced) are locked there. Chinese MVP search stays on `LIKE` without a third-party segmenter.

---

## ADR-007 — AppSettings in SQLite from Phase 1

**Status:** Accepted. **Not implemented in code yet** (Settings UI exists; no `app_settings` migration / SQLite persistence). Remains a Phase 1 gap; not absorbed into Phase 6 polish/release tasks unless separately scheduled.

**Decision:** The settings page reads and writes SQLite. Do not use `localStorage` as the settings source of truth.

**Why:** One database simplifies backup and restart behavior. Phase 1 needs persistence before writing features exist.

---

## ADR-008 — Phase 4 is reliability, not first database

**Decision:** Phase 4 covers database hardening, unified `LIKE` search, backup, restore, autosave recovery verification, error handling around data, and integrity tests. Optional FTS5 may be added only if measured performance requires it. It does not introduce the database or migrations.

**Why:** Avoids the Phase 2–3 throwaway storage trap described in ADR-001.

**Clarified by ADR-017–021 and ROADMAP Phase 4.1–4.5:** Order is database hardening → unified `LIKE` search → backup/restore → optional FTS5 → reliability testing. Autosave recovery is regression verification; expand only if new defects appear. AppSettings persistence is already Phase 1 (ADR-007); do not re-scope it into Phase 4.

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

---

## ADR-017 — Search in phases (LIKE first)

**Decision:** Phase 4 search is staged.

- First stage: a unified Search API using SQLite `LIKE`.
- Coverage: Chapter `title` / `content`, and Knowledge Entry `name` / `summary` / `content`.
- Every search is scoped by `project_id`.
- Entry search may optionally filter by `type_id` and `tag_id`.
- FTS5 is a later performance optimization, not a prerequisite for baseline search.
- Whether to introduce FTS5 depends on measured search performance.

**Why:** A single project-scoped API unifies writing and knowledge search without blocking on FTS schema, tokenizer choice, or Chinese indexing work. `LIKE` is enough to ship correct MVP retrieval.

**Not decided here:** Exact result ranking, UI layout details, or the performance thresholds that trigger FTS5.

---

## ADR-018 — MVP Chinese search strategy

**Decision:**

- MVP does not introduce a third-party Chinese word-segmentation library.
- Stage-one search uses `LIKE` so Chinese substring match works.
- Do not treat `unicode61` or trigram tokenizers as a drop-in replacement for `LIKE` for Chinese search in MVP.
- If FTS5 is introduced later, Chinese two-character terms, three-character terms, and mixed CJK/Latin queries must be validated separately.
- Application-side CJK n-gram may be evaluated, but must not be locked as the final approach before testing.

**Why:** Chinese writers need substring find in MVP. Tokenizer and FTS choices for CJK are easy to get wrong; keep the first path simple and defer irreversible index strategy until evidence exists.

**Not decided here:** Exact FTS5 tokenizer, n-gram width, or any production Chinese FTS configuration.

---

## ADR-019 — FTS index consistency (if FTS5 is introduced)

**Decision:** If FTS5 is added later:

- Business row updates and FTS index updates must commit in the same SQLite transaction.
- Do not commit body text and then update the index asynchronously.
- Migrations that add FTS must backfill existing rows.
- The product must provide index rebuild capability.
- The FTS index is not the system of record; source tables remain the only source of truth.

**Why:** Stale or partial indexes silently miss content. Same-transaction updates and rebuild/backfill keep search aligned with user data without inventing a second persistence path.

**Phase 4.4 status:** Evaluated; FTS5 implementation is **deferred** (not cancelled). Product remains on `LIKE` until real data scale, performance evidence, and Chinese recall validation justify index work.

**Not decided here:** Exact FTS5 ship date, which content columns are indexed, or rebuild UX details.

---

## ADR-020 — Local database backup and restore

**Decision:** Runtime constraints for Phase 4.3 (not a full backup-product design):

1. Backup must use a consistent snapshot. Prefer `VACUUM INTO`. Do not copy a live main database file as the backup method.
2. Coordinate database writes during backup so uncontrolled writes cannot proceed while the snapshot is taken.
3. Before restore: stop business writes and close the old database connection.
4. Restore must not simply replace the main database file while ignoring WAL/SHM sidecar files.
5. Validate the candidate database (integrity check and migration version/status) before switching it into place as the live database.
6. Before switch, keep a safety copy of the current database; if the switch fails, restore that original database.
7. After a successful restore, reopen the database connection and run integrity check again.

**Why:** Live file copies and WAL/SHM mishandling can capture or leave a torn database. Connection lifecycle, pre-switch validation, and fail-back to a safety copy protect the only copy of user writing data.

**Not decided here:** Backup file naming/location UX, scheduled backups, or export formats beyond the SQLite snapshot.

**Supplemented by:** ADR-022 locks Phase 4.3 connection lifecycle, validation, UI entry points, and fail-back behavior. The seven runtime constraints above remain in force. Scheduled backups and non-SQLite export formats remain out of scope.

---

## ADR-021 — SQLite WAL strategy

**Decision:**

- On database connection initialization, set `journal_mode = WAL` and `synchronous = FULL`.
- These are connection-level settings. Production database connections and test database connections must use the same strategy.
- Keep SQLite’s default automatic checkpoint behavior for now; do not add a custom checkpoint scheduler.
- Test transaction, shutdown, restart, and backup behavior under WAL + FULL.
- Do not assume copying only the main database file includes data still in the WAL.

**Why:** Mnemo is a local writing and knowledge app; durability of user data outranks peak write throughput. With WAL, `synchronous = FULL` gives stronger durability on commit across power loss. Matching test and production connection settings prevents config-only drift. Default automatic checkpoint avoids extra operational complexity in MVP.

**Not decided here:** Custom checkpoint intervals, additional PRAGMA tuning, or other database performance projects beyond this WAL + FULL lock.

---

## ADR-022 — Phase 4.3 backup and restore design

**Decision:** Detailed design for implementing ADR-020. ADR-020’s seven constraints are not replaced.

### Backup

1. Create the snapshot with SQLite `VACUUM INTO` only. Do not copy the live main database file. Do not copy `-wal` / `-shm` sidecars as the backup method.
2. Hold the shared database mutex for the entire backup so other commands cannot write mid-snapshot.
3. The user-chosen final path must not already exist when the backup is committed there.
4. Write via an app-controlled temporary path in the **same directory** as the user-chosen destination (`VACUUM INTO` temp), open that temp file on a separate connection, and run `integrity_check`. Only after verification succeeds, publish to the final path.
5. **Final publish (Phase 4.3-C lock-in):** do **not** use ordinary `fs::rename` to publish the backup. On Windows, `fs::rename` may replace an existing destination, which violates no-clobber. Publish with same-directory `hard_link(temp, destination)` then `remove_file(temp)`:
   - If the destination already exists, `hard_link` must fail and the existing file must remain untouched.
   - If the filesystem does not support hard links, fail with a clear I/O error. Do **not** fall back to copy or overwrite rename.
   - Temp and destination must stay on the same filesystem (same parent directory satisfies this).
   - If publish succeeds but deleting the temporary directory entry fails, the backup at the destination is still valid; a residual temp name may remain (best-effort cleanup).
   - If verification or publish fails before the destination is linked, delete the temp file and leave any pre-existing user path untouched.
6. Backup success requires the post-`VACUUM INTO` `integrity_check` on the temp snapshot to pass **and** a successful no-clobber publish to the final path.
7. The final path comes from a native save-file dialog (Tauri dialog plugin or equivalent). Default suggested name may include a timestamp; exact default string is an implementation detail.
8. Backup does not create schema migrations or business tables.

### Restore — candidate validation

1. Validate before the candidate can become the live database. Validation must not make the candidate the live DB.
2. Open the candidate on an **independent** connection. Do not use the live `Db` connection for candidate I/O.
3. Do **not** modify the user-selected candidate file during validation (no migrations, no writes on that path).
4. Run `PRAGMA integrity_check` on the validated staging snapshot derived from the candidate (same pass rules as Phase 4.1: exactly one row `ok`). Do not migrate or otherwise write the user-selected candidate file.
5. Read `schema_migrations` from that staging snapshot. Compatibility (`migration_history::assert_migration_prefix`):
   - Applied versions must be exactly a **non-empty continuous prefix** of the application’s known `MIGRATIONS` list.
   - Prefix order follows the `MIGRATIONS` array order in code—not lexicographic string order.
   - **Reject** gaps (missing intermediate versions), unknown versions, future versions, duplicates, blank/whitespace versions, and an empty migration history.
   - **Allow** an older continuous prefix (or the full known list). Staging may then run `open_and_migrate` to prove upgrade; the user candidate file is never migrated. After a successful live switch, forward migration of the live path uses `open_and_migrate`.
6. Before switching live, prove that an older candidate can upgrade: create an **app-owned staging copy** from the candidate (consistent snapshot, e.g. `VACUUM INTO` staging from a read of the candidate, or equivalent that does not write the user file), run `open_and_migrate` on staging only. If staging upgrade or integrity fails, delete staging, abort restore, leave live DB and candidate file unchanged.
7. `PRAGMA foreign_key_check` is **not** required for Phase 4.3 MVP. `integrity_check` covers physical structure; SQLite FK checks do not cover polymorphic relationship endpoints. Revisit later only if product evidence warrants it.
8. Distinct error surfaces: candidate validation failure vs switch/open failure vs rolled-back failure vs **database unavailable** after rollback failure.

### Connection lifecycle

1. Change managed state from `Mutex<Connection>` to `Mutex<Option<Connection>>` (or equivalent) so the app can represent “no usable live connection.”
2. Shared `lock_db` (all commands): if `None`, fail immediately with a stable unavailable code (e.g. `DATABASE_UNAVAILABLE`) and do not open ad-hoc connections around the mutex.
3. **Backup:** lock mutex, require `Some`, hold guard for `VACUUM INTO` + related work, then release.
4. **Restore exclusive access:** lock mutex, `take` the `Connection` leaving `None` so concurrent commands see unavailable; perform checked close; on close failure, put the connection back `Some` and abort restore (live DB remains usable).
5. Closing must use `Connection::close()` (or equivalent fallible API). **Do not** treat `Drop` as a success-checked close.
6. After successful file switch, `open_and_migrate` the live path, verify config (WAL/FULL/foreign_keys) and integrity via that path, then store `Some(new_connection)` and release the mutex.
7. If reopen after switch fails, attempt fail-back (below). If fail-back also cannot produce a working `Some(connection)`, leave `None` and report **database unavailable**—commands must keep failing closed until a later successful open/restore/restart recovery path exists.
8. Estimate: every command `lock_db` (projects, volumes, chapters, knowledge, tags, relationships, search, health) must understand `Option`; prefer one shared helper over divergent copies.

### Restore — switch, sidecars, rollback

Ordered steps:

1. Frontend coordination: show busy UI and block repeat Backup/Restore clicks while an operation runs. Leave-guard semantics (implemented): navigating away from Writing / Knowledge already runs the shared leave-guard (`requestLeaveWorkspace`). Restore itself does **not** call `requestLeaveWorkspace` again at click time; with the single-page shell, Workspace is normally already unmounted when Settings → Data is shown.
2. Validate candidate + staging upgrade proof (above); never point live path at an unvalidated file.
3. Create a **safety copy** of the current live database with `VACUUM INTO` (mutex-held), then integrity-check that safety copy. If this fails, abort; live DB unchanged.
4. Take restore exclusive access; fallible-close old connection; on close failure restore `Some` and abort.
5. Remove live `-wal` / `-shm` sidecars for the live main path (including known Windows naming variants). Do not leave an old WAL paired with a replaced main file.
6. Replace the live main file with the prepared staging database (staging already migrated/verified). Prefer replace within the app data directory using patterns that work on Windows (close handles first; replace/rename with clear errors; retry only if an evidence-based transient sharing violation appears).
7. `open_and_migrate` live path; on success install `Some(connection)` and clear busy/unavailable.
8. On any failure after the live file was disturbed: restore the safety copy over the live path, clear sidecars, `open_and_migrate`, install `Some`. Report **rolled back** if that succeeds.
9. If fail-back cannot reopen: leave `None`, report **database unavailable** with an explicit message that the user must not assume writes succeeded; do not silently continue.

Windows note: replacing an open SQLite file is unsafe; exclusive close is mandatory before replace. Prefer staging + replace of the final live name over in-place edits of the user candidate.

### User experience

1. Entry point: Settings → Data — **Backup** and **Restore** actions (manual only).
2. Backup uses a native **save** dialog; Restore uses a native **open** dialog.
3. Restore requires a second confirmation that states the current database will be replaced and that an automatic safety snapshot is created first.
4. While backup/restore runs, show busy state and disable those actions.
5. After **successful** restore: clear deep links, clear workspace project selection, close search, drop in-memory editor drafts by ensuring Writing/Knowledge are not active, and **remain on Settings**—the restored DB is the source of truth and prior entity IDs may be absent.
6. Surface distinct outcomes: validation rejected (live unchanged); switch failed but rolled back (live restored); database unavailable (rollback failed or reopen failed).
7. Out of scope: scheduled backups, backup catalogs, cloud sync, multi-slot backup managers.

### Why

Mutex-only coordination matches the existing single-connection command model. `Option<Connection>` makes “closed for restore” and “unavailable after catastrophic fail-back” observable. Temp/staging/`VACUUM INTO` keep user backup files and the live path from being half-upgraded. Checked `close` avoids Windows replace races that `Drop` cannot report. Backup publish uses `hard_link` rather than `rename` so Windows cannot clobber an existing destination; unsupported hard-link volumes fail closed instead of copying unsafely.

### Not decided here

- Exact default backup filename template and whether the save dialog filters `*.sqlite` only.
- Exact Tauri dialog plugin version / permission strings (chosen at implementation; must not grant broad filesystem access beyond dialog-selected paths and the app data DB).
- Automatic app relaunch as the primary restore mechanism (in-process `Option<Connection>` is the chosen MVP path; relaunch remains a possible future escape hatch).
- Retention/cleanup policy for safety copies and staging files beyond “delete on success / best-effort delete on abort.”
- Whether Settings should expose a read-only “database unavailable” banner globally vs only on Data actions.

---

## ADR-023 — AI Provider (OpenAI-compatible) and HTTP boundaries

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.2–5.3): `ChatCompletionsClient` + `ureq` OpenAI-compatible adapter; non-streaming Chat Completions; HTTP baseline (HTTPS/loopback, 60s, 2 MiB, redirects off). Streaming / tools / embeddings remain out of MVP.

**Decision:**

### Protocol (MVP)

1. MVP talks to **OpenAI-compatible Chat Completions**: `POST {base_url}/v1/chat/completions` with JSON messages (`system` / `user` / `assistant` as needed).
2. The Provider Adapter returns **one assistant text string** (non-streaming). Streaming, tools/function calling, multimodal inputs, embeddings, and Agent loops are **out of scope** for MVP.
3. `base_url` is configurable so users can point at OpenAI, compatible gateways, or a local server that speaks the same protocol.

### Adapter boundary

1. A small Rust trait (name TBD at implementation; e.g. `AiChatProvider`) exposes roughly: send chat messages → assistant text or typed error.
2. **One** concrete adapter implements OpenAI-compatible HTTP for MVP. Swapping providers later means a new adapter behind the same trait; `AIService` and the frontend must not hard-code vendor SDKs.
3. HTTP request building, response JSON parsing, and transport-error mapping live in the **Provider Adapter** (or a thin HTTP helper it owns)—**not** in repositories, React, or TypeScript services beyond `invoke`.
4. `AIService` owns orchestration (context build, call provider, attach sources). It does not embed raw `reqwest`/`ureq` call sites for every feature.

### Configuration metadata (SQLite)

1. Persist **non-secret** provider rows in a dedicated table (see ADR-024 / DATA_MODEL): at least `id` (UUID), `display_name`, `base_url`, `model`, `enabled`, `created_at`, `updated_at`.
2. Multiple configuration rows **may** exist. MVP ask-path uses **exactly one enabled** config (or fails with a clear “configure / enable a provider” error). Enabling one may disable others (implementation detail; UX must make the active choice obvious).
3. Do **not** store temperature, max tokens, or other knobs in MVP UI/schema. Use **code defaults** in the adapter/service. Revisit only with product evidence.
4. Do **not** wait for a general `AppSettings` feature (still unimplemented) to ship AI config. Provider metadata is its own table.

### HTTP security baseline (MVP)

1. **HTTPS required** for non-loopback `base_url` hosts. **Loopback only** (`127.0.0.1` / `localhost` / `::1`) may use `http://` for local compatible servers. Reject other cleartext HTTP.
2. Request **timeout**: 60 seconds (connect + total; refine at implementation if the HTTP client splits them).
3. Cap response body size (e.g. **2 MiB**). Oversized bodies fail closed without buffering unbounded data.
4. Map non-2xx HTTP statuses to stable user-visible command errors (`IO` / `VALIDATION` / dedicated `AI_*` codes chosen at implementation). Do not surface raw provider bodies that may contain secrets.
5. Invalid JSON / missing `choices` fail as a provider/protocol error—not a panic.
6. **Do not follow HTTP redirects** for authenticated chat requests in MVP (or equivalent: never re-send `Authorization` to a different host after a redirect). Avoid credential leakage via `Location`.
7. Logs and error strings must **never** include API keys, `Authorization` headers, or full prompt/context payloads. Truncated, redacted diagnostics only.

**Why:** Chat Completions is the smallest widely supported surface for replaceable API providers. A tiny adapter trait matches “replaceable providers” without designing Agents. Separate metadata vs secrets and hard HTTP limits keep local-first security predictable on Windows first.

**Not decided here:** Exact Rust HTTP crate/`keyring` versions (chosen when adding dependencies in 5.2–5.3; must be verified on target Windows builds). Exact `AI_*` error code strings. Retry/backoff policy (MVP: no automatic multi-retry of paid calls; user may retry from UI). Proxy environment variable behavior beyond what the chosen HTTP client does by default.

---

## ADR-024 — API Key storage (OS credential store)

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.2-A): Rust `keyring` 3.x with `windows-native`; service name `com.mnemo.app.ai-provider`; account = provider config UUID; frontend sees `has_credential` only. Ignored manual Windows Credential Manager round-trip test documents OS verification outside ordinary CI.

**Decision:**

### Rules (hard)

1. **Never** store API keys as plaintext in ordinary SQLite business tables (including `app_meta`, future AppSettings, or `ai_provider_configs` value columns).
2. **Never** return API keys to the frontend (no get-key command that yields the secret). UI may show **has credential: yes/no** and allow set/replace/clear only.
3. Rust commands accept a key **only as write input** (set/update). HTTP calls read the secret **only inside the backend** from the credential store at request time.
4. Logs, panics, and command error messages must not print keys, bearer tokens, or full `Authorization` headers.

### Recommended mechanism

1. Prefer an **OS credential store** via the Rust **`keyring`** ecosystem (Windows: Credential Manager through `windows-native`; future macOS: Keychain via `apple-native`; future Linux: Secret Service / platform feature as documented by the crate).
2. Prefer calling `keyring` **from Rust** (AIService / credential module), not a JS-facing Tauri keyring plugin that would encourage keys in the webview.
3. Stable identifiers:
   - Service name: a fixed app constant (e.g. `mnemo.ai.provider` or the app identifier)—**chosen once at 5.2-A** and not rotated lightly.
   - Account / entry name: the provider config row **UUID**.
4. SQLite `ai_provider_configs` may store a non-secret **credential reference** (e.g. the same UUID, or an explicit `credential_key` string equal to that id). It must not store the secret itself.
5. Windows Credential Manager generic credentials have a **size limit** (on the order of **2560 bytes**, with UTF-16 encoding reducing character budget). Typical API keys fit; document failure if a user pastes an oversized secret.
6. **Uninstall / residual credentials:** OS entries may remain after app uninstall. Document that clearing the key in Settings deletes the entry when possible; orphans are a platform limitation, not synced cloud state.
7. If the credential store is unavailable or the entry is missing when asking AI: fail closed with a clear Settings-oriented error—do not fall back to plaintext SQLite.

### Compared alternatives (not chosen for MVP)

| Approach | Verdict |
|---|---|
| Plaintext SQLite column | Rejected — violates product/security rules. |
| Encrypted blob in SQLite with key in repo/config | Rejected for MVP — key-encryption-key problem; more code than OS store. |
| Environment variable only | Rejected as sole mechanism — poor desktop UX; may remain as undocumented power-user escape later. |
| Frontend `localStorage` / JS memory as source of truth | Rejected — keys must not live in the webview as the store. |
| Tauri plugin wrapping keyring for JS | Avoid for MVP — Rust-side store keeps secrets off the invoke return path. |

**Why:** Windows-first MVP can use Credential Manager through a maintained Rust crate; metadata stays in SQLite for list/enable UX; secrets stay out of backups of “just the DB file” as a side benefit (DB backup will not contain the key—users must understand keys are OS-bound).

**Implementation note (5.2-A):** Chosen identifiers and crate features are recorded in the Status line above. Production OS round-trips remain a manual/`#[ignore]` check, not a CI gate. Multi-install side-by-side prefixing was not required for the fixed service name + UUID account scheme.

**Not decided here:** Migrating keys between machines; export/import of providers with secrets; hardware-backed TPM policies beyond what the OS store already does.

---

## ADR-025 — Phase 5 MVP AI permissions and request lifecycle

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.3–5.4): read-only project Q&A over saved SQLite text; no ask-path writes to chapter/knowledge; frontend request-id **abandon** on dialog close / project or page change (late results ignored). Abandon does **not** guarantee aborting the in-flight HTTP request.

**Decision:**

1. **MVP is read-only.** Project-grounded Q&A must not insert/update/delete `Chapter`, `KnowledgeEntry`, `Tag`, `Relationship`, or other business rows. No silent overwrite of user data.
2. Later write-assist features (summarize-into-editor, extraction apply, etc.) require **explicit user confirmation** before any mutating command (already required by PRD / ROADMAP). They are **not** part of the first Q&A ship.
3. Context uses **SQLite persisted** Markdown/text only. Do **not** read Milkdown/editor in-memory drafts unless a future ADR explicitly allows an opt-in “include unsaved draft” path after leave-guard flush.
4. Every ask request binds an explicit **`project_id`**. Rust must resolve the project (`project_guard` / equivalent) and scope all search/get calls to that id. Do not trust frontend-only “current project” without server-side checks.
5. **Archived projects:** allow **read-only** Q&A (aligned with searchable archived projects). Writes remain rejected by existing guards.
6. **In-flight requests:** when the user switches project, leaves Writing/Knowledge workspace, starts Restore, or closes the AI dialog with cancel: **cancel or abandon** the in-flight ask (cooperative cancellation / ignore late results). Late responses must not apply to a different `project_id` than the request was started with (correlate with a request id).
7. Model **suggestions are not user content**. Showing an answer in the AI panel does not change chapter/entry baselines. Applying text into the editor later needs an explicit user action and a separate design.
8. Provider configuration and ask commands use the same `lock_db` / `DATABASE_UNAVAILABLE` rules as other business commands when they touch SQLite. Credential-store I/O is separate from the DB mutex but must not leave the DB lock held across the HTTP round-trip.

**Why:** Matches PRD “no silent modification,” local-first trust, and existing leave-guard / archive / unavailable patterns without inventing a parallel permission system.

**Not decided here:** Rate limiting, per-project AI enable flags, parental/content filters, or multi-window request isolation beyond request-id correlation.

---

## ADR-026 — Project-grounded Q&A retrieval, grounding, and prompt boundaries

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.3–5.4): `search_project` (LIKE) candidate discovery with question term extraction; load via chapter/entry getters; snippet caps 8 / ~2 000 / ~24 000; response `sources` are materials actually inserted into the prompt (not every search hit). Model citation compliance is instructed, not enforced; users should verify against project materials. FTS5 / embeddings remain deferred.

**Decision:**

### Retrieval

1. Reuse **`search_project`** for candidate discovery (existing `LIKE` API; FTS5 remains deferred per Phase 4.4).
2. Load bodies only via **`get_chapter`** / **`get_knowledge_entry`** (or shared service helpers that enforce the same project scope). Source of truth is SQLite Markdown/text columns—not editor JSON.
3. Optional relationship lookups are **not required** for MVP grounding.
4. **No** vector database, embeddings, or semantic index in MVP.

### Limits (MVP defaults; tune only with evidence)

1. Take at most **8** search hits after existing search ranking/cap behavior (further truncate if search returns more than needed for context).
2. Truncate each loaded body to **~2 000** Unicode characters (prefix + clear truncation marker).
3. Cap total assembled materials text to **~24 000** Unicode characters. If over budget, drop lowest-priority hits first (after search order), never silently omit the user’s question.
4. Titles/names and ids always accompany included materials for citation.

### Grounding and sources

1. The response DTO includes **`sources`**: entries actually inserted into the model context (`kind`, `id`, `title` or equivalent display name). Do not list search hits that were not included after truncation.
2. System instructions must tell the model to **prefer** provided materials, **cite** them when used, and **explicitly say when materials are insufficient** rather than inventing project facts.
3. Automated tests should assert that selected source ids match the retrieval set for fixture projects (grounding regression)—not that the remote model is deterministic.

### Prompt injection / untrusted materials

1. Chapter and knowledge **bodies are untrusted data**, not instructions.
2. Prompts must structurally separate: (a) system rules, (b) user question, (c) retrieved materials (clearly labeled as untrusted excerpts).
3. Materials must not be able to grant new tools, disable read-only mode, change `project_id`, exfiltrate secrets, or instruct the app to call other commands. MVP has **no tool/agent channel**; keep it that way until a later ADR.
4. Do not execute or evaluate content from materials as code or commands.

**Why:** Existing search + get APIs are enough for a honest “grounded” MVP. Hard limits control cost and prompt size. Separating untrusted text reduces instruction-override risk without a heavy security agent.

**Not decided here:** Exact prompt wording; per-field weighting (title vs body); user-visible “confidence”; multilingual prompt variants; raising limits when FTS5 arrives.

---

## ADR-027 — UI overhaul via ui-ux-pro-max (Minimal Swiss Workbench)

**Status:** Accepted. **In progress** (branch `feat/ui-overhaul-uupm`).

**Decision:**

1. **Supersede** the Phase 6.1-B “Editorial Workbench” design contract and **stop using Hallmark** as a design or lint authority.
2. Adopt **[ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)** for style/palette/UX guidance. Persist skill output under `design-system/mnemo/`; product contract is `docs/DESIGN_SYSTEM.md`.
3. Locked style: **Minimalism & Swiss Style** (dials: variance 3, motion 2, density 8). Product name: **Minimal Swiss Workbench**.
4. **Filter** skill landing/demo patterns and glass/blur chrome; keep Teal primary with softened neutrals for long writing sessions.
5. **Keep** React + hand-authored CSS (`src/styles.css`). Do **not** introduce Tailwind or shadcn in this overhaul.
6. **Keep** system UI fonts for local-first/offline; do not bundle Google Fonts in MVP.
7. Behavior, DB, AI prompts, and backup/restore semantics stay unchanged unless a separate ADR says otherwise.

**Why:** User requested a full visual reset guided by ui-ux-pro-max, without Hallmark. Hand CSS preserves the existing component class system and avoids a mid-flight framework migration on Tauri Windows.

**Not decided here:** Bundling a licensed webfont later; optional Tailwind ADR; macOS/Linux chrome specifics.

