# OPALUS — Architecture Decisions

**Version:** 0.4  
**Status:** Through Phase 5.4 (AI MVP Q&A); Phase 7 Agent ADRs (028–031); ADR-028/029 revised 7-C-B4 (Global Agent); UI contract ADR-027; ADR-033 chapter attach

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

- Only **custom** knowledge types (`is_builtin = false`) may **define and edit** a field schema. Built-in types stay global and read-only per ADR-005; users cannot configure their `schema`.
- **Clarification:** The product **may seed** non-empty `schema.fields` on built-in types (migration). Seeding is not the same as letting users edit built-in schemas. Entry UIs may show and edit `custom_fields` values for those seeded keys.
- Allowed field types: `text`, `textarea`, `number`, `boolean` only.
- Reuse create/update knowledge-type and knowledge-entry commands for writes. Schema column shape is unchanged.
- `schema` JSON shape: root object with a `fields` array of `{ key, label, type }`. Empty schema is `{"fields": []}`; legacy `{}` means no custom fields.
- `custom_fields` is a JSON object keyed by field `key`. Missing keys mean unset (do not invent defaults).
- Entry save **merges**: values for keys in the current schema come from the form; keys outside the current schema are retained. Deleting a schema field does **not** delete the corresponding `custom_fields` key. Renaming `label` does not change `key`. Changing `type` does not auto-convert or delete stored values.
- UI must not drop undisplayed orphan keys on save. JSON parse failure must not silently rewrite storage to `{}`.
- Archived projects remain read-only for schema and entry edits.

**Why:** PRD/ROADMAP call for custom fields without requiring a full form engine. Passthrough-only leaves no user-visible value; a four-type schema on custom types matches worldbuilding needs while preserving ADR-005 and existing columns. Seeded built-in fields give useful structure on Character/Location/etc. without opening built-in type editing.

**Not decided here:** Required fields, default values, field dependencies, grouping, select/date/rich-text types, or orphan-key purge UI.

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

**Why:** OPALUS is a local writing and knowledge app; durability of user data outranks peak write throughput. With WAL, `synchronous = FULL` gives stronger durability on commit across power loss. Matching test and production connection settings prevents config-only drift. Default automatic checkpoint avoids extra operational complexity in MVP.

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

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.2–5.3): `ChatCompletionsClient` + `ureq` OpenAI-compatible adapter; non-streaming Chat Completions; HTTP baseline (HTTPS/loopback, 60s, 2 MiB, redirects off). **Amended by ADR-029 (Phase 7-B):** MVP one-shot `complete()` and HTTP baseline remain; optional multi-turn / tool-capable adapter surface is added for Agent without removing the Q&A path. Streaming and embeddings remain deferred unless a later ADR says otherwise.

**Decision:**

### Protocol (MVP)

1. MVP talks to **OpenAI-compatible Chat Completions**: `POST {base_url}/v1/chat/completions` with JSON messages (`system` / `user` / `assistant` as needed).
2. The Provider Adapter’s MVP surface returns **one assistant text string** (non-streaming) via `ChatCompletionsClient::complete()`. For Phase 5, streaming, tools/function calling, multimodal inputs, embeddings, and Agent loops were **out of scope**.
3. **Phase 7 amendment (ADR-029):** An **additional** adapter method (name TBD at implementation; e.g. `complete_turn`) may send tools and parse provider tool-calls into OPALUS’s **internal** tool protocol. The MVP `complete()` path used by `ask_about_project` **must keep working**. Multimodal inputs and embeddings remain out of scope until a later ADR.
4. `base_url` is configurable so users can point at OpenAI, compatible gateways, or a local server that speaks the same protocol.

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

**Why:** Chat Completions is the smallest widely supported surface for replaceable API providers. A tiny adapter trait matches “replaceable providers” without designing Agents. Separate metadata vs secrets and hard HTTP limits keep credential handling predictable on Windows first.

**Not decided here:** Exact Rust HTTP crate/`keyring` versions (chosen when adding dependencies in 5.2–5.3; must be verified on target Windows builds). Exact `AI_*` error code strings. Retry/backoff policy (MVP: no automatic multi-retry of paid calls; user may retry from UI). Proxy environment variable behavior beyond what the chosen HTTP client does by default.

---

## ADR-024 — API Key storage (OS credential store)

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.2-A): Rust `keyring` 3.x with `windows-native`; service name `com.opalus.app.ai-provider`; account = provider config UUID; frontend sees `has_credential` only. Ignored manual Windows Credential Manager round-trip test documents OS verification outside ordinary CI.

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
   - Service name: a fixed app constant (e.g. `opalus.ai.provider` or the app identifier)—**chosen once at 5.2-A** and not rotated lightly.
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

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.3–5.4): read-only project Q&A over saved SQLite text; no ask-path writes to chapter/knowledge; frontend request-id **abandon** on dialog close / project or page change (late results ignored). Abandon does **not** guarantee aborting the in-flight HTTP request. **Amended by ADR-029 / ADR-030 (Phase 7-B):** The **Ask / `ask_about_project` path remains read-only forever under this ADR.** Confirmed writes (if any) use a **separate Agent execution channel** with Proposal + Confirmation Ticket—not a weakening of this ask path. Chapter body apply is further gated by ADR-031 (not open in early Phase 7).

**Decision:**

1. **Ask path is read-only.** Project-grounded Q&A (`ask_about_project` / equivalent one-shot ask) must not insert/update/delete `Chapter`, `KnowledgeEntry`, `Tag`, `Relationship`, or other business rows. No silent overwrite of user data.
2. Write-assist / Agent mutations require **explicit user confirmation** before any mutating service call (PRD). They are **not** part of the Phase 5 Q&A ship. Phase 7 introduces them only via ADR-029/030 (and ADR-031 for chapter bodies)—**never** by teaching the ask path to write.
3. Ask context uses **SQLite persisted** Markdown/text only. Do **not** read Milkdown/editor in-memory drafts unless a future ADR explicitly allows an opt-in “include unsaved draft” path after leave-guard flush.
4. Every ask request binds an explicit **`project_id`**. Rust must resolve the project (`project_guard` / equivalent) and scope all search/get calls to that id. Do not trust frontend-only “current project” without server-side checks. **Amended 7-C-B4 / ADR-029:** Agent has an application-level Global Session with **optional** `agentBoundProjectId`. UI instant Search / Phase 5 Ask remain bound-convenience paths. AgentRuntime project-content tools may run unbound when the tool call carries an explicit `project_id` (PolicyEngine); binding focus-locks that id. Absence of a bound project does **not** authorize a silent default project or a single cross-project body dump.
5. **Archived projects:** allow **read-only** Q&A (aligned with searchable archived projects). Writes remain rejected by existing guards; Agent WRITE/DANGER tools must fail the same way.
6. **In-flight requests:** when the user switches or clears `agentBoundProjectId`, starts Restore, deletes/unavailable the bound project, or cancels/abandons an in-flight ask from the AI surface (Phase 5 dialog or Phase 7 Agent Workspace): **cancel or abandon** in-flight project-scoped ask/agent work (cooperative cancellation / ignore late results). Late responses must not apply to a different `project_id` (or to a cleared bound context) than the request was started with (correlate with a request / task id + scope). Leaving Home/Writing/Knowledge/Settings **does not** by itself clear `agentBoundProjectId` (ADR-028). **Open (Phase 7):** true HTTP abort vs abandon-only—see ADR-029.
7. Model **suggestions are not user content**. Showing an answer does not change chapter/entry baselines. Applying text into the editor later needs an explicit user action (ADR-031).
8. Provider configuration and ask/agent commands use the same `lock_db` / `DATABASE_UNAVAILABLE` rules when they touch SQLite. Credential-store I/O is separate from the DB mutex but must not leave the DB lock held across the HTTP round-trip.

**Why:** Matches PRD “no silent modification,” user data trust, and existing leave-guard / archive / unavailable patterns. Keeping Ask read-only while adding a separate confirmed-write channel avoids a silent permission escalation.

**Not decided here:** Rate limiting, per-project AI enable flags, parental/content filters, or multi-window request isolation beyond request-id correlation.

---

## ADR-026 — Project-grounded Q&A retrieval, grounding, and prompt boundaries

**Status:** Accepted (Phase 5.1-B). **Implemented** (Phase 5.3–5.4): `search_project` (LIKE) candidate discovery with question term extraction; load via chapter/entry getters; snippet caps 8 / ~2 000 / ~24 000; response `sources` are materials actually inserted into the prompt (not every search hit). Model citation compliance is instructed, not enforced; users should verify against project materials. FTS5 / embeddings remain deferred. **Amended by ADR-029 (Phase 7-B):** A controlled **tool/agent channel** may exist for AgentRuntime; project materials and tool results remain **untrusted** and cannot grant tools, raise risk tiers, or change `project_id`. The Phase 5 ask path may keep pre-retrieval grounding; Agent may call `search_project` / getters as SAFE tools instead of (or in addition to) one-shot context packing.

**Decision:**

### Retrieval

1. Reuse **`search_project`** for candidate discovery (existing `LIKE` API; FTS5 remains deferred per Phase 4.4). Agent Workspace local search and Agent SAFE search share this API.
2. Load bodies only via **`get_chapter`** / **`get_knowledge_entry`** (or shared service helpers that enforce the same project scope). Source of truth is SQLite Markdown/text columns—not editor JSON.
3. Optional relationship lookups are **not required** for MVP grounding; Agent may expose relationship list tools later as SAFE reads.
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
2. Prompts must structurally separate: (a) system rules, (b) user question, (c) retrieved materials (clearly labeled as untrusted excerpts). Tool results in Agent mode are likewise untrusted data (ADR-029).
3. Materials must not be able to grant new tools, disable read-only mode, change `project_id`, raise Policy risk tiers, exfiltrate secrets, or instruct the app to call other commands. Phase 5 MVP had **no tool/agent channel**. Phase 7 introduces a channel **only** via ADR-029’s allowlisted ToolRegistry + PolicyEngine—not via material text.
4. Do not execute or evaluate content from materials as code or commands.

**Why:** Existing search + get APIs are enough for a honest “grounded” MVP. Hard limits control cost and prompt size. Separating untrusted text reduces instruction-override risk without a heavy security agent.

**Not decided here:** Exact prompt wording; per-field weighting (title vs body); user-visible “confidence”; multilingual prompt variants; raising limits when FTS5 arrives.

---

## ADR-027 — UI overhaul via ui-ux-pro-max (Minimal Swiss Workbench)

**Status:** Accepted. **In progress** (branch `feat/ui-overhaul-uupm`).

**Decision:**

1. **Supersede** the Phase 6.1-B “Editorial Workbench” design contract. **Hallmark is retired permanently** as a design, lint, or redesign authority for OPALUS (see ADR-032).
2. Adopt **[ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)** for style/palette/UX guidance. Persist skill output under `design-system/opalus/`; product contract is `docs/DESIGN_SYSTEM.md`.
3. Locked style: **Minimalism & Swiss Style** (dials: variance 3, motion 2, density 8). Product name: **Minimal Swiss Workbench**.
4. **Filter** skill landing/demo patterns and glass/blur chrome; keep Teal primary with softened neutrals for long writing sessions.
5. **Keep** React + hand-authored CSS (`src/styles.css`). Do **not** introduce Tailwind or shadcn in this overhaul.
6. **Keep** system UI fonts for offline-capable desktop use; do not bundle Google Fonts in MVP.
7. Behavior, DB, AI prompts, and backup/restore semantics stay unchanged unless a separate ADR says otherwise.
8. **Phase 7 note:** Unifying Search + Ask AI into an AppShell **docked Agent Workspace** (ADR-028) is an **interaction-architecture** change authorized by that ADR. It must reuse the existing design system (`docs/DESIGN_SYSTEM.md` / tokens)—**not** a second visual overhaul. Do not introduce Tailwind/shadcn for the Agent Workspace.

**Why:** User requested a full visual reset guided by ui-ux-pro-max, without Hallmark. Hand CSS preserves the existing component class system and avoids a mid-flight framework migration on Tauri Windows.

**Not decided here:** Bundling a licensed webfont later; optional Tailwind ADR; macOS/Linux chrome specifics.

---

## ADR-028 — Docked Global Agent Workspace (Search ⊂ Agent entry)

**Status:** Accepted (Phase 7-B; revised **7-C-B1** docked panel; revised **7-C-B4** Global Agent). **UI in progress** (Phase 7-C; not Done). Supersedes the Phase 7-B draft that described a Dialog-style “Command Center,” and supersedes the 7-C-B1 **project-workspace availability gate**.

**Decision:**

### Product positioning

1. OPALUS Agent is an **application-level Global Agent**. It belongs to **AppShell**, not to a Writing/Knowledge project workspace.
2. The Agent column is available on **Home, Writing, Knowledge, and Settings**. Presence does **not** depend on the active page or on whether a project is open in Main.
3. Capabilities depend on an **optional** project context (`agentBoundProjectId`). Lack of a bound project still allows Global capabilities (below); it does **not** hide the panel.

### Shell layout

1. The product entry is an **AppShell-level docked Agent Workspace** (right column)—**not** a Dialog, Modal, or temporary popup Command Center.
2. Layout columns: **Sidebar** | **AppShell Main** (Header + current page) | **Agent Workspace** (when expanded).
3. One shared Agent Workspace instance is **AppShell-resident** across all pages. It is **not** owned by a page-local workspace and **must not** replace Writing Properties or Knowledge Detail panes.
4. Expanded: the panel occupies an independent width. Collapsed: it consumes **no** main-content width (main `1fr` expands).
5. Reuse the existing design system (`docs/DESIGN_SYSTEM.md` / `src/styles.css`). Do **not** introduce a new UI framework, Tailwind, shadcn, floating windows, or a visual redesign for this panel.

### Default expand / collapse

1. Default app window width is **960px** (`tauri.conf.json`). The Agent Workspace **must not** default-expand in a way that makes the Writing editor unusable at that width.
2. **Narrow / default 960px:** default **collapsed**.
3. **Sufficiently wide windows:** default **expanded**.
4. The user may always expand or collapse manually (Header control) on **any** page.
5. Persist **`agentPanelExpanded`** in `localStorage` (layout preference only).
6. The exact responsive breakpoint is chosen at GUI acceptance—**do not** hard-code a documentation-only pixel value (e.g. do not lock “1200px” in this ADR).

### Availability (Global Agent)

1. **Panel always available** at AppShell level (Home / Writing / Knowledge / Settings). Header expand/collapse and Ctrl+K are not gated on Writing/Knowledge or on a bound project.
2. **Capability (amended multi-chat):** Agent is always unified/global. Project tools require an **explicit** `project_id` argument (PolicyEngine). There is **no** UI project-binding focus lock and no `PROJECT_MISMATCH` from session bind.
3. **Multi-session chats:** The Agent column hosts a **session list + active chat** (Cursor-style). Sessions persist in SQLite `agent_chat_sessions` (one row per chat). Users may create, switch, and delete chats. Concurrent tasks are per session.
4. **Do not** add a single cross-project full-text body search API. Discovery remains metadata (`list_projects` / name filter); body search/mutation targets one `project_id` per tool call.

### Project context lifecycle (`agentBoundProjectId`)

1. **`agentBoundProjectId`** is the Agent’s current optional project context (memory in 7-C; not a chat schema).
2. Entering a project in Writing / Knowledge **synchronizes** `agentBoundProjectId` to that project. Do not leave `routeWorkspaceProjectId` and `agentBoundProjectId` inconsistent for long: opening a workspace project updates the bound id.
3. Leaving Writing / Knowledge (e.g. to Home or Settings) **retains** `agentBoundProjectId`.
4. Choosing another project **from the Agent** updates the bound id **and** navigates Main to that project’s workspace (Writing or Knowledge as appropriate to the selection path).
5. The user may **explicitly clear** the Agent project context.
6. Clear the bound id when the project is **deleted**, **unavailable**, or after **Restore success**.
7. Changing or clearing the bound id: abandon in-flight project-scoped search/ask; clear or isolate **Project Results** for the prior id; **retain Global Transcript**.

### Interaction

1. Header keeps **one** control: expand/collapse Agent (removes separate Search and Ask AI buttons).
2. **Ctrl+K:** **expand** the panel when collapsed, then **focus** the input. If already expanded, **focus only**. Available on all pages. When `dialogDepth > 0`, ignore Ctrl+K (existing modal priority).
3. **With bound project — local content search on input** (debounce; `search_project` only for `agentBoundProjectId`) with stale-response protection. Hits open chapters/entries via existing App openers.
4. **With bound project — AI only after explicit submit** → `ask_ai_about_project` (or a later read-only Agent turn). Do **not** call the provider on every keystroke. No mandatory `/ask` grammar.
5. **Without bound project —** show Global help / project-picker UX; disable project Ask submit and project content search invokes.
6. Without an enabled provider or API key: **project local search remains fully usable** when bound; ask/submit shows a clear Settings-oriented error/empty state.
7. Project hits, answers, and Sources share the panel but must remain **visually/structurally distinct** from Global Transcript / project-picker results.
8. After successful navigation from a hit or Source, the Agent Workspace **stays expanded** (does not auto-collapse).
9. The Agent Workspace is **not** a Modal and **must not** use Dialog focus-trap. **Escape** does **not** default-collapse the panel; real Modals keep existing `DialogBackdrop` Escape rules.

### State model (logical; not a chat schema)

**Layout state (may persist):**

1. **`agentPanelExpanded`** — boolean; `localStorage`; independent of conversation / project binding.

**Context & ephemeral work state (memory only; Phase 7-C):**

1. **`agentBoundProjectId`** — optional; see lifecycle above.
2. **Global Transcript** — global/help/project-picker conversation UI state; **retained** across project switches; cleared on app restart (and on Restore as needed).
3. **Project Results** — query, content-search hits, Ask status/answer/sources for the **current** bound project only. Switching or clearing the bound id clears or isolates prior Project Results and invalidates prior request scopes. 7-C does **not** require multi-project history caches.
4. **Collapsing** the panel does **not** clear Global Transcript, bound id, or current Project Results.
5. **App restart** does not restore ephemeral conversation or bound id; only layout preference may restore.
6. No chat database / Agent Session persistence in this phase (Phase 7-I + schema ADR later).

### Panel regions (IA)

1. Header: bound project (or “no project”) + clear/bind affordance + collapse control  
2. Scrollable body: Global Transcript / project picker; when bound—local hits, answers/Sources (later: tool/journal/proposals)  
3. Footer: fixed input + explicit submit (submit semantics depend on bound context)  

Later WRITE/DANGER proposals (ADR-030) may appear in the body when those phases ship—out of scope for 7-C implementation.

### Relationship to Ask path & later Agent

1. Phase 5 `ask_ai_about_project` remains the 7-C **project-bound** submit backend (or is replaced later by read-only Agent turns in 7-E). **Ask semantics stay permanently read-only** (ADR-025).
2. Phase 7-C does **not** implement AgentRuntime, tool calling, write tools, Proposal/Confirmation Ticket, Global LLM chat channel, or chat history persistence (ADR-029–031 remain for later slices; Global Context dialogue via Runtime is **7-E+**).

**Why:** Writers need Agent on Home before opening a project. Docking at AppShell keeps Search ⊂ Agent without stealing Writing Properties or Knowledge Detail. Optional project binding is a focus aid; unbound Agent may still target projects via explicit `project_id` under PolicyEngine (no silent default project; no single cross-project body search API).

**Not decided here:** Exact pixel breakpoint; exact i18n label/icon; optional power-user prefixes (default: none); streaming tokens in the transcript UI; 7-E Global LLM tool/prompt design.

---

## ADR-029 — Agent Runtime, internal tool protocol, and provider tool boundary

**Status:** Accepted (Phase 7-B; **amended 7-C-B4** for Global Session / optional project context). **Implemented** through 7-I: provider tool protocol (7-D), read-only Runtime (7-E), write Runtime with Proposals (7-F–7-H), and persisted Global Session (7-I, migration `0009_agent_sessions`).

**Decision:**

### Runtime placement and boundaries

1. Add a Rust **AgentRuntime** under `src-tauri/src/ai/` (submodule layout TBD at implementation; e.g. `ai/agent/`).
2. **Responsibilities:** own AgentSession / AgentTask lifecycle; call Provider adapter turns; validate and dispatch tool calls through ToolRegistry + PolicyEngine; record ExecutionJournal; auto-apply WRITE with UndoLedger (ADR-030); create proposals via ProposalManager for DANGER only; never apply DANGER side effects without a valid Confirmation Ticket.
3. **May call existing Services** (same as `AIService` today). **Must not** open SQL in the runtime, touch Repositories directly, or perform arbitrary filesystem I/O (backup/restore stay behind their services + OS dialogs).
3a. **Text import (supplement):** User-selected paths and paste go through ImportService staging (`staged_import_id`). SAFE `get_staged_import_summary` and WRITE `apply_staged_import` operate on staged buffers only—models never receive a general `read_file(path)` tool.
4. **Tauri commands** are IPC only: start/cancel task, confirm/reject proposal, read session/journal snapshots as needed. TypeScript does not execute business mutations for the Agent.
5. Keep **`ask_about_project` / `ChatCompletionsClient::complete()`** for compatibility and simple Q&A. Agent is a **parallel orchestration path**, not a rewrite that deletes Phase 5.

### Session model (Global Session; optional project context) — amended 7-C-B4

1. **`AgentSession` is a chat conversation** (UUID), not “one session ≡ one `project_id`.” Multiple sessions coexist in Runtime + SQLite.
2. Sessions do **not** carry a binding focus id. Tools target projects only via explicit `project_id` args.
3. Each chat’s journal/messages persist per `agent_chat_sessions` row; switching chats does not cancel other sessions’ in-flight tasks.
4. Models / materials **cannot** grant tools or bypass PolicyEngine.
5. Restore success clears all chat sessions and recreates a default empty chat.

### Permission / tool scope classes

| Class | When allowed | Examples (illustrative) | Forbidden |
|---|---|---|---|
| **Global metadata (SAFE)** | Always (incl. unbound) | `list_projects`, `get_project` metadata, help | Inventing project ids; silent cross-project body dump APIs |
| **Project content (SAFE)** | Explicit non-empty `project_id` arg; if bound, arg must equal bound id | `search_project`, chapter/entry getters, relationship lists for that id | Missing `project_id`; other projects’ ids while bound (`PROJECT_MISMATCH`) |
| **WRITE** | Auto-apply + UndoLedger (ADR-030); same `project_id` rules as Project content (except global `create_project`) | Mutations via Services; user-visible review / undo | Silent Ask-path writes; inventing a default project |
| **DANGER** | Proposal + strong confirm (ADR-030); same `project_id` rules | Ticketed mutations via Services | Silent deletes; Ask-path deletes |

Tool declarations should record whether they require a bound/explicit `project_id` (7-D detail).

### Modules (logical)

| Module | Role |
|---|---|
| `ToolRegistry` | Allowlisted tool declarations (name, description, JSON Schema, risk tier, **scope class**, handler → Service) |
| `PolicyEngine` | Enforce risk tier, **optional** project scope, budgets; **immutable by model output** |
| `ProposalManager` | Build proposals + tickets for **DANGER** (ADR-030) |
| `UndoLedger` | Persist WRITE inverses for review / undo (ADR-030) |
| `ExecutionJournal` | Append-only in-memory log for the task (tool calls, denials, outcomes) |
| `AgentSession` | **Global** conversation + optional `bound_project_id` + tool message history (memory-first) |
| `AgentTask` | One user submit → bounded loop until final text, need_confirmation, failure, cancel, or budget exhaust |

### Internal tool protocol (provider-agnostic)

OPALUS’s canonical types (names illustrative):

1. **ToolDeclaration:** `{ name, description, parameters_json_schema, risk_tier, side_effect_class, scope_class }`
2. **ToolCall:** `{ call_id, name, arguments: JSON object }`
3. **ToolResult:** `{ call_id, ok: true, payload: JSON }` or **ToolError:** `{ call_id, ok: false, code, message }` (no secrets)
4. Arguments must validate against the declaration schema **before** PolicyEngine and before Service calls. Invalid args → ToolError, not panic.
5. Provider adapters **translate** vendor tool-call JSON ↔ internal ToolCall/ToolResult. AgentRuntime never branches on vendor-specific field names outside the adapter.

### Multi-turn loop

1. User submit → AgentTask with session messages + system policy text (including whether a project is bound).
2. Adapter turn may return assistant text and/or tool calls.
3. Each tool call: schema validate → PolicyEngine (project-content requires explicit `project_id`; if bound, arg must match bound id) → (SAFE: execute Service; WRITE: auto-apply via Services + UndoLedger record; DANGER: emit Proposal, pause for strong confirm—ADR-030) → append ToolResult/Error to journal + session.
4. Loop until: no tool calls (final answer), DANGER confirmation required, cancel, or budget hit.
5. **Budgets (initial defaults; tune with evidence):** max **16** tool-call rounds per task; max **60s** wall clock per HTTP turn (existing); total task wall clock **120s** (DANGER confirm wait does not count). Context/token budget: reuse ADR-026 order-of-magnitude caps for injected materials; truncate tool payloads similarly.

### Capability detection and degradation

1. Record whether the active provider/model **supports tools** (config flag and/or probe—**Open Question** for auto-probe vs user toggle; default for 7-D: **explicit capability flag** on provider config or code allowlist, not fragile sniffing).
2. If tools unsupported: with a **bound project**, the Agent Workspace falls back to **Phase 5-style read-only ask** (pre-retrieval + `complete()`) and **disables** WRITE/DANGER proposals; local `search_project` remains available. If **unbound**, do not call `ask_about_project`; Global metadata UX / static help remain (ADR-028 7-C); true Global LLM turns wait for 7-E design.
3. Pseudo-JSON tool calling without provider tools is **not** the primary design (optional later escape hatch only with strict schema validation).

### Session / Task / Journal persistence

1. **Phase 7-C–7-H:** Session, Task, Journal are **in-memory** (process lifetime). No `AIConversation` / `AIMessage` tables in 7-B.
2. **Phase 7-I** may persist sessions—requires a dedicated schema ADR then. That ADR **must** allow Global Session rows with **nullable** `project_id` / bound-project fields; do not assume every conversation row is project-scoped. Do not invent chat tables “just in case” before 7-I.
3. Journal is the source for UI “what ran” and for post-write verification notes—not a substitute for SQLite business truth.

### Cancellation and DB locking

1. Do **not** hold the live DB mutex across HTTP (same as ADR-025).
2. Tool Service calls take the DB lock only for the Service duration.
3. **Cancel:** Task cancel flag checked between tool calls and before starting a new HTTP turn. **Open Question:** wire true HTTP abort into `ureq`/adapter (desired for 7-E+; until then document abandon-vs-abort like Phase 5).
4. Restore / bound-project switch or clear / project delete: cancel or abandon ActiveTask that was project-scoped; do not apply late results to the wrong (or null) bound project. Collapsing the panel or changing Main page alone does **not** cancel the Global Session.

### Prompt injection

1. System/policy rules are not overridable by materials or tool payloads.
2. ToolRegistry is a **code allowlist**; models cannot register tools.
3. PolicyEngine ignores any “authorization” claims inside content.

**Why:** Separates vendor protocols from business execution, keeps Services as the only mutators, preserves Phase 5 ask compatibility, and matches Global Agent (ADR-028 7-C-B4) without equating Session to a single project.

**Not decided here:** Exact Rust module file tree; streaming token events; multi-window concurrent sessions; 7-E Global LLM prompt packaging.

---

## ADR-030 — Tool risk tiers, apply-then-undo (WRITE), Proposal (DANGER)

**Status:** Accepted (Phase 7-B); **amended** for Cursor-like WRITE auto-apply + UndoLedger (DANGER still confirm-first).

**Implemented:** 7-F–7-H Proposal path retained for DANGER; WRITE auto-executes through Services with a persisted UndoLedger (`agent_undo_entries`), task review UI, and conflict-closed undo.

**Decision:**

### Risk tiers

| Tier | Meaning | Authorization |
|---|---|---|
| **SAFE** | Read/search/preview/navigate helpers | Auto-execute in Runtime after schema + scope checks |
| **WRITE** | Create/update/reorder/attach; non-cascade edits; chapter body apply | Auto-execute via Services → record UndoLedger entry → continue loop; user reviews / undoes after |
| **DANGER** | Delete/archive/project delete/backup/restore/key ops | Preview when available + strong confirm → ticketed execute → verify (not Agent-undoable after confirm) |
| **FORBIDDEN** | Read API key; raw SQL; arbitrary FS; silent chapter overwrite; mutate built-in types; bypass `project_guard` | Hard deny; ToolError; never proposal |

Models cannot raise a tool’s tier. Materials/tool results cannot change Policy.

### Project scope

1. **Amended 7-C-B4 / ADR-029; amended global writes:** Session is **Global** with **optional** `bound_project_id`. Project-content SAFE tools and WRITE/DANGER tools that mutate project entities require an **explicit** non-empty `project_id` argument. When unbound, any existing project id is allowed (global Agent). When bound, `project_id` must equal the bound id. Global metadata SAFE tools and global WRITE `create_project` may run unbound without a target project id.
2. Tools that accept entity ids must re-resolve the entity and ensure it belongs to the authorized project (existing Service guards). Cross-project ids → ToolError.
3. Unbound session + project-content / project-mutating tool **without** `project_id` → ToolError (`INVALID_ARGUMENTS`; do not invent a default project). Binding is not required for authorization when `project_id` is present.
4. Archived projects: SAFE reads OK; WRITE/DANGER fail via existing writable guards (except today’s `delete_project` hard-delete behavior—treat as DANGER; **Open Question** whether Agent should refuse deleting archived projects until `preview_delete_project` exists).

### WRITE: auto-apply + UndoLedger

1. Runtime prepares the mutation (preview / before snapshot / preconditions), **executes immediately** through Services, then appends a successful ToolResult so the model can continue.
2. Each successful WRITE inserts an `agent_undo_entries` row: `id`, `task_id`, `session_id`, `project_id`, `tool_id`, `summary`, structured `inverse_json`, `status` (`applied` / `undone` / `expired` / `conflict`), `created_at`, `expires_at`.
3. **Inverse (MVP):** `create_*` → delete by id; `update_*` / `edit_chapter_content` → restore before snapshot. Conflict (missing entity / hash mismatch) → `conflict`, never silent overwrite.
4. **TTL:** default **7 days**; global hard cap ≈ **200** applied rows (evict oldest).
5. Task end exposes `applied_changes[]` for the review strip; IPC: undo one change, undo all for a task, list undoable (session-scoped optional).
6. DANGER executions after confirm are **not** Agent-undoable (journal audit only).

### Proposal (DANGER only)

A Proposal is a **user-visible intent to mutate**, not a mutation — used for DANGER:

- `proposal_id`, `task_id`, `session_id`, `tool_name`, `risk_tier`
- `canonical_arguments` (normalized JSON) + `args_hash`
- `expected_preconditions`, `human_summary`, `preview`
- `status`: `pending` | `accepted` | `rejected` | `expired` | `executed` | `failed` | `conflict`

### Confirmation Ticket (DANGER)

1. Created only when the user **accepts** a pending DANGER Proposal.
2. One-shot, TTL default **5 minutes**, args-hash bound; execute re-reads preconditions; mismatch / expiry / reuse → fail closed.
3. Reject / dismiss → no Service call.

### Batch policy

1. **WRITE tools may run consecutively** in one Assistant turn and across model rounds (no per-WRITE pause).
2. **DANGER** still pauses the task (one Proposal per mutating DANGER call); later tool_calls in that turn are skipped pending confirmation.
3. Do **not** invent distributed multi-command SQL rollback; UndoLedger is per WRITE call, undone in reverse order for “undo all”.

### Forbidden shortcuts

1. No silent Ask-path writes.
2. No auto-approving DANGER.
3. Chapter **body** WRITE still requires ADR-031 hash/conflict guards (but not a pre-apply confirm ticket).

**Why:** Cursor-like throughput for multi-entity extraction while keeping deletes gated and WRITE reversible.

**Not decided here:** Soft-delete recycle bin for DANGER; full writing version tree.

---

## ADR-031 — Protected chapter body editing

**Status:** Accepted (Phase 7-B); **amended** for WRITE auto-apply + UndoLedger (still hash-gated).

**Implemented** (7-G+): `edit_chapter_content` captures before/after + line diff + `sha256` content-hash precondition; apply fails closed on newer body/`updated_at`; successful applies enter UndoLedger for restore.

**Decision:**

1. Agent must use `edit_chapter_content` (not a raw `save_chapter_content` tool).
2. Body apply requires:
   - **Before** text (SQLite at prepare) and **After** Markdown
   - Diff available for review UI
   - Content hash of Before as precondition
   - **Auto-apply** on WRITE path (ADR-030); UndoLedger stores Before for restore
   - On execute / undo: re-read chapter; hash/`updated_at` mismatch → **conflict**, do not overwrite newer user edits
   - Failed execute leaves previous SQLite content unchanged
3. Backup/Restore is **not** a substitute for chapter version history.
4. Unsaved editor drafts remain out of Agent context (ADR-025); operate on **saved** content only.

**Why:** Highest-trust write stays conflict-safe while matching apply-then-undo UX.

**Not decided here:** Three-way merge; full revision table.

---

## ADR-032 — Retire Hallmark permanently

**Status:** Accepted.

**Decision:**

1. **Do not use Hallmark** for any OPALUS UI work—new screens, redesigns, audits, lint (`sloplint`), themes, or craft gates—regardless of whether the skill is still installed on a machine.
2. **Uninstall** the Hallmark agent skill from the local skills directory (`~/.agents/skills/hallmark` or equivalent). Do not reinstall it for this project.
3. UI authority for OPALUS is, in order:
   - Product contract: `docs/DESIGN_SYSTEM.md` + runtime `src/styles.css` / `design-system/opalus/`
   - Guidance skill: **ui-ux-pro-max** only (ADR-027)
4. Agents must **not** read Hallmark `SKILL.md`, run its scripts, or follow `/hallmark` verbs even if the skill reappears in a session catalog.

**Why:** User requested permanent removal. ADR-027 already superseded Hallmark; this ADR makes non-use and uninstall explicit so docs, rules, and agent behavior stay aligned.

**Not decided here:** Whether other design skills (brand, design-system, ui-styling) remain optional helpers under the same product contract.

---

## ADR-033 — Agent chapter context attach (Cursor-style)

**Status:** Accepted.

**Decision:**

1. Writers may **attach up to three saved chapters** as Agent context chips for the **current Agent chat session** (memory only; not a Policy bind).
2. Affordance mirrors Cursor file attach: removable chips above the Agent input; Writing **Send to Agent**; Agent **Add chapter** picker; optional **Add current chapter** when Writing has a chapter open.
3. Opening a chapter does **not** auto-attach. Cross-project attach **replaces** the chip list with the new chapter.
4. On submit, the client sends `focused_chapter_ids`; the runtime loads **saved** bodies (truncated to the existing chapter excerpt budget), appends an untrusted “Focused chapters” block to the model user turn, and keeps the journal user text free of that dump.
5. Clear chips on Restore success, chapter delete (Writing or confirmed Agent delete), and when the user removes a chip. Missing chapters are skipped at inject time.
6. Does **not** include unsaved editor drafts, `@` mention parsing, knowledge-entry attach, or whole-volume attach in this ADR.

**Why:** Authors need Cursor-like explicit context for a chapter without resurrecting a hard project-bind lock or stuffing untrusted full text from the frontend.

**Not decided here:** Persisting attaches in SQLite with the chat row; `@` grammar in the textarea.

