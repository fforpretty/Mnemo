# OPALUS — Development Roadmap

**Version:** 0.4  
**Status:** Phase 5–6 as before; Phase 7 Global Agent delivered through 7-I (7-A–7-D complete; 7-C Global Workspace implemented; 7-E read-only Runtime; 7-F Confirmed WRITE; 7-G Protected chapter editing; 7-H Dangerous operations; 7-I persisted Global Session). Streaming and true HTTP abort remain optional follow-ups under 7-I.

## Development Philosophy

OPALUS will be developed incrementally.

The priority is to build a stable novel writing and knowledge workspace before introducing AI.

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

**Status:** Shell delivered. **AppSettings SQLite persistence remains open** (Settings UI exists; theme / language / autosave preferences are not yet stored in SQLite and do not survive restart). Not in Phase 6’s ten polish/release tasks; remains a Phase 1 gap / Deferred until scheduled.

Tasks:

- [x] Design main application layout.
- [x] Implement sidebar navigation.
- [x] Implement workspace area.
- [x] Implement settings page.
- [ ] Persist AppSettings in SQLite (theme, language, editor/autosave preferences as needed).
- [x] Implement reusable dialogs and forms.
- [x] Establish global UI state (not a substitute for database state).
- [x] Create basic empty states and loading states.

Deliverable:

A navigable desktop application with a UI shell. Full “settings that survive restart” waits on the open AppSettings persistence task above.

## Phase 2 — Writing Management

**Goal:** Implement the core writing workflow on SQLite.

**Status:** Core writing workflow delivered. Still open: recalculate/persist `word_count` on save, editable chapter status, and project progress display.

Tasks:

- [x] Add migrations for Project, Volume, and Chapter.
- [x] Create and manage projects in SQLite.
- [x] Create and manage volumes in SQLite.
- [x] Create and manage chapters in SQLite.
- [x] Support hierarchical chapter organization with cycle checks in Rust.
- [x] Integrate a Markdown editor.
- [x] Implement chapter autosave (debounce while typing; save on chapter switch and app close; transaction updates `content` and `updated_at`). **Note:** `word_count` is not yet recalculated in that save path—see open word-count task.
- [ ] Implement word count (column exists; not computed/updated on save or shown as a writing metric UI).
- [ ] Implement chapter status (schema default + read-only display exist; no user-facing status edit API/UI yet).
- [ ] Implement project progress display.
- [x] Implement writing content search with SQL `LIKE` (unified project search; also covered under Phase 4.2).

Deliverable:

Users can create a project, organize chapters, write Markdown, and reopen the app without losing chapter content. All of that data lives in SQLite.

## Phase 3 — Knowledge Base

**Goal:** Build the structured knowledge management system on SQLite.

**Status:** Complete for MVP knowledge workflow. Polymorphic `EntityTag` remains Deferred (ADR-014); entry tags ship as `knowledge_entry_tags`.

Tasks:

- [x] Add migrations for KnowledgeType, KnowledgeEntry, Relationship, Tag, and entry–tag links (`knowledge_entry_tags`). Polymorphic `EntityTag` deferred (ADR-014).
- [x] Seed built-in knowledge types as global read-only rows.
- [x] Implement custom knowledge types scoped to a project.
- [x] Create and edit knowledge entries (required `project_id`).
- [x] Phase 3.4 — Support custom fields (ADR-016, minimal dynamic form):
  - Custom KnowledgeTypes only: edit `schema.fields` with types `text` | `textarea` | `number` | `boolean`.
  - Entry UI renders and saves `custom_fields` from the type schema using merge + orphan-key retention.
  - Built-in types stay read-only (no user-configurable schema); no new tables, migrations, or Tauri commands.
  - Done when a user can define fields on a custom type, edit values on entries of that type, reload without losing orphan keys, and never silently overwrite JSON with `{}` on parse failure.
- [x] Implement tags.
- [x] Implement knowledge search and filtering with SQL `LIKE`.
- [x] Implement knowledge entry details.
- [x] Implement relationships between knowledge entries.
- [x] Link chapters with knowledge entries.
- [x] Enforce polymorphic relationship (and tag) integrity in Rust inside write transactions.

Deliverable:

Users can manage worldbuilding for a project and connect it with chapters. Entries are not shared across projects.

## Phase 4 — Data Reliability

**Goal:** Harden local data and ship project-scoped search. This phase does **not** introduce SQLite for the first time. Order is fixed by ADR-017–022.

### 4.1 Database Hardening

**Status:** Complete.

- [x] Apply locked connection settings from ADR-021: `journal_mode = WAL`, `synchronous = FULL` (same on production and test connections).
- [x] Keep SQLite default automatic checkpoint; do not add a custom checkpoint scheduler.
- [x] Add startup / open-path `integrity_check` (hardening and crash-recovery detection). This is separate from Phase 4.3 restore-gate validation—do not duplicate restore switch logic here.
- [x] Test database restart and migration behavior under WAL + FULL.
- [x] Align test and production database-related configuration with ADR-021.

### 4.2 Unified Search

**Status:** Complete.

- [x] Implement a unified Search API (ADR-017).
- [x] Use SQLite `LIKE` for stage-one search (ADR-018).
- [x] Search Chapter `title` / `content` and Knowledge Entry `name` / `summary` / `content`.
- [x] Require `project_id` on every search; support optional Entry `type_id` / `tag_id` filters.
- [x] Ship a unified search UI for writing and knowledge.

### 4.3 Backup & Restore

Design is locked by ADR-020 (runtime constraints) and ADR-022 (detailed design). No business-table Migration.

**Status:** Complete (implementation, automated tests, and GUI manual acceptance).

Acceptance targets:

- Manual Backup / Restore from Settings → Data only (no schedules, catalogs, or cloud sync).
- Backup: mutex-held `VACUUM INTO` into a same-directory temp file → `integrity_check` on that temp → no-clobber publish via `hard_link(temp, destination)` then `remove(temp)`. Never ordinary `rename` for publish (Windows rename may overwrite). If the destination already exists, publish fails and the existing file is left untouched. If the volume does not support hard links, fail closed—do **not** fall back to copy or overwrite rename. Never copy live main/WAL/SHM as the backup method.
- Restore: independent candidate validation (integrity + known `schema_migrations` as a **continuous prefix** of `MIGRATIONS`); staging upgrade proof without writing the user file; live safety copy; fallible connection close; WAL/SHM handling; same-directory staging/displaced replace; `open_and_migrate`; fail-back to safety copy; `DATABASE_UNAVAILABLE` if fail-back cannot reopen.
- Distinct user-visible outcomes: validation rejected; rolled back; unavailable.
- After successful restore: clear deep links and workspace selection, drop in-memory editor state by leaving Writing/Knowledge, and **remain on Settings**.

Implementation slices:

- [x] **4.3-B (docs):** ADR-022 + ARCHITECTURE / DATA_MODEL / ROADMAP alignment.
- [x] **4.3-C:** `Mutex<Option<Connection>>` + shared `lock_db` unavailable behavior; backup command (`VACUUM INTO`, temp verify, hard_link no-clobber publish).
- [x] **4.3-D:** Candidate validation + staging upgrade proof + restore switch, sidecar handling, safety-copy fail-back, unavailable state.
- [x] **4.3-E:** Settings → Data UI, native save/open dialogs, restore confirmation, busy state, post-success UI reset (Settings), error mapping, restore navigation lock.
- [x] Explicit error handling around backup, restore, integrity, close, and fail-back failures (`VALIDATION` / `IO` / `DATABASE` / `RESTORE_*` / `DATABASE_UNAVAILABLE`).
- [x] Restore-gate `integrity_check` and migration checks remain distinct from Phase 4.1 startup hardening checks.

Verification:

- [x] **Automated:** `cargo test --lib`, `npm run test`, `npm run typecheck`, `npm run build` covering backup, candidate validation, restore switch/rollback/unavailable, and frontend data-op helpers.
- [x] **GUI manual acceptance:** Save/Open cancel paths; Backup success/failure; Restore confirm cancel; validation / `RESTORE_ABORTED` / `RESTORE_ROLLED_BACK` / success cleanup; restore-busy navigation lock. (Phase 0 Ping / Test SQLite UI later removed from Settings for release.)

### 4.4 FTS5 Optimization

**Status:** Evaluated; **implementation deferred** (not cancelled). Current product remains on `LIKE` (ADR-017 / ADR-018). Revisit when real project scale, performance measurements, and Chinese recall evidence justify FTS5.

- [x] Decide whether to implement FTS5 in this phase based on measured need → **defer**; keep `LIKE`.
- [ ] If proceeding later: validate Chinese two-character, three-character, and mixed CJK/Latin queries (ADR-018).
- [ ] Keep business data and FTS index updates in the same SQLite transaction (ADR-019).
- [ ] Migration must backfill existing rows; provide index rebuild.
- [ ] Source tables remain the only source of truth; FTS is not authoritative.

### 4.5 Reliability Testing

**Status:** Complete for this phase’s automated reliability matrix.

Final verification (Phase 4.5-E): `cargo test --lib` 226 passed; `npm run test` 101 passed; `npm run typecheck` ok; `npm run build` ok.

Coverage delivered in 4.5 (test-focused; no Restore/Search/Backup production logic rewrite):

- [x] **B1:** Relationship cleanup + entity delete atomicity (TEMP TRIGGER abort / rollback).
- [x] **B2:** Cross-project search and relationship list isolation.
- [x] **C:** Restore failure-matrix disk inventory (connection Option + live/safety/displaced/failed/staging/WAL/SHM).
- [x] **D1:** Backup Command regression (`None` / empty path / success / exists / error codes).
- [x] **D2:** Frontend invoke contracts for Backup / Restore / Search.
- [x] **D3:** Early migration upgrades (0001–0003 → head) + `foreign_keys=OFF` config negative.
- [x] **D4:** Non-empty search + foreign type/tag validation; `list_tags` same-name project isolation.
- [x] Autosave regression: existing Vitest chapter-save / editor-session coverage retained; no new autosave feature work (verification only).
- [ ] Large-project / performance search fixtures: **deferred** (benefit limited until real scale data; FTS decision also deferred).
- [x] Docs synced to Phase 4.1–4.5 outcomes; ADR-021 `synchronous` unchanged.

Deliverable:

A stable writing and knowledge application with unified project search, backup/restore, and stronger integrity guarantees. FTS5 only if performance evidence justifies it.

## Phase 5 — AI Assistant

**Goal:** Introduce AI capabilities based on the user's own materials.

**MVP (locked by ADR-023–026; implemented through 5.4 and GUI-accepted):** Project-grounded **read-only** Q&A over **saved** SQLite Markdown/text for the current `project_id`, with **source citations**. No vector DB; reuse `search_project` + get-by-id. API keys in OS credential store (not SQLite plaintext). Closing Ask AI or switching project **abandons** late UI results; it does **not** guarantee aborting an in-flight HTTP request.

### 5.1 Architecture decisions

**Status:** Complete.

- [x] **5.1-A:** Read-only readiness audit (existing services, UI hooks, gaps).
- [x] **5.1-B:** ADR-023–026 + ROADMAP / ARCHITECTURE / DATA_MODEL sync (**docs only**; no AI code).

### 5.2 Provider configuration & credentials

**Status:** Complete.

- [x] **5.2-A:** Credential store module + `keyring` (`windows-native`); service id `com.opalus.app.ai-provider`; account = provider UUID (ADR-024). Ignored manual Windows Credential Manager round-trip test exists. **No** plaintext key columns.
- [x] **5.2-B:** `ai_provider_configs` Migration `0007` (metadata only) + Commands + Settings → AI Provider UI (list/create/edit/enable, set/replace/clear key without reading key back).

### 5.3 Backend ask path

**Status:** Complete.

- [x] **5.3-A:** OpenAI-compatible Provider Adapter (`ureq`, non-streaming) + HTTP baseline (HTTPS/loopback, 60s timeout, 2 MiB body cap, no auth redirect) (ADR-023).
- [x] **5.3-B:** `AIService` orchestration: project guard, term extraction + `search_project`, context builder (ADR-026), call provider; do not hold DB mutex across HTTP.
- [x] **5.3-C:** Tauri `ask_ai_about_project` (+ provider config commands from 5.2) + Rust tests (isolation, limits, missing key / provider failures, empty-context ask).

### 5.4 Frontend Q&A

**Status:** Complete (GUI acceptance).

- [x] **5.4-A:** Header Ask AI dialog (Search-like), bound to workspace `project_id`; mutually exclusive with Search.
- [x] **5.4-B:** Sources UI (navigate chapter/entry), busy state, project-switch / page-leave / dialog-close **abandon** of late results, user-visible error mapping (ADR-025). Abandon ≠ HTTP cancel.

### 5.5 Regression

**Status:** Complete (automated regression evidence; OS Credential Manager live round-trip remains `#[ignore]` manual).

- [x] Grounding fixture tests (sources ⊆ context set — materials actually inserted into the prompt).
- [x] Cross-project rejection.
- [x] Invoke contracts.
- [x] Credential non-leak checks.

### Deferred from Phase 5 (absorbed or still open)

Moved into **Phase 7** (Global Agent Workspace / Agent) unless noted:

- Chat history persistence → Phase **7-I** (schema ADR required then; Global Session + nullable project; not in 7-B).
- Streaming responses → optional under **7-I** / separate ADR.
- Chapter summarization / extraction / consistency → after read-only Agent (**7-E+**); write-back still needs confirmation (ADR-030/031).
- AI writing assist / write-back → **7-F** / **7-G** (confirmed Proposal path; Ask path stays read-only per ADR-025).
- Agent / tool calling → **7-D** / **7-E** (ADR-029).
- FTS5 / embeddings / vector retrieval → still **Deferred** (Phase 4.4); not required for Phase 7.
- Local model runtime → Future Development.
- General AppSettings persistence (Phase 1 gap)—**not** a blocker for `ai_provider_configs` or Phase 7.

Deliverable:

An AI assistant that can answer questions from the user's project materials with visible sources, without silently modifying data.

## Phase 6 — Polish and Release

**Goal:** Prepare the application for public release.

Tasks:

- [ ] Improve UI consistency — **Cream Gallery** / design-system overhaul via **ui-ux-pro-max only** (`docs/DESIGN_SYSTEM.md`, ADR-027); Hallmark permanently retired (ADR-032)—do not reinstall or invoke.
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

OPALUS 1.0 — A usable open-source novel writing and knowledge workspace.

## Phase 7 — Global Agent Workspace & Agent

**Goal:** AppShell **Global Agent** as the natural-language entry on every page; optional project binding for content Search/Ask; later AgentRuntime that can search, reason, and (with confirmation) operate through existing Rust Services—without making AI a prerequisite to use OPALUS.

**Architecture lock:** ADR-028–031 (Phase 7-B; ADR-028/029 revised **7-C-B4** for Global Agent + optional project context). Ask path remains permanently read-only (ADR-025). Provider keys stay in OS store (ADR-024). No arbitrary SQL/FS from the model. No cross-project body search.

### 7-A — Read-only architecture audit

**Status:** Complete.

**Goal:** Code-backed inventory of Search/Ask, commands/services, provider limits, and ADR conflicts.

**Non-goals:** Code changes; new ADRs (those are 7-B).

- [x] Search + Ask wiring, `search_project` / `ask_about_project` chains, capability matrix, provider gaps, runtime feasibility notes.

### 7-B — Architecture & ADR design

**Status:** Complete (docs).

**Goal:** Accept ADR-028–031; sync ARCHITECTURE / PRD / ROADMAP / DATA_MODEL stance; define Phase 7 slices.

**Non-goals:** Implement Palette, Runtime, migrations, or behavior changes.

- [x] ADR-028 (initially Command Center; **revised 7-C-B1** docked panel; **revised 7-C-B4** Global Agent); ADR-029 Runtime + tool protocol (**amended 7-C-B4** Global Session); ADR-030 Proposal/Ticket; ADR-031 protected chapter body (capability closed until 7-G).
- [x] Amend ADR-023/025/026 for coexistence (do not delete Ask read-only rules).

### 7-C — Global Agent Workspace (UI)

**Status:** Complete (GUI accepted). ADR-028/029 revised **7-C-B4** (Global Agent + optional project context).

**Goal:** AppShell-resident Global Agent on Home / Writing / Knowledge / Settings; optional `agentBoundProjectId`; Global Transcript vs Project Results; unbound project metadata UX via `listProjects`; bound reuse of `search_project` / `ask_ai_about_project`; Header expand/collapse + Ctrl+K globally; default collapsed at 960px; persist `agentPanelExpanded` only.

**Prerequisites:** 7-B; ADR-028/029 (**7-C-B4**).

**Slices:**

| Slice | Status | Intent |
|---|---|---|
| **7-C-B3** | Complete | Read-only architecture correction review (Global Agent gap analysis) |
| **7-C-B4** | Complete (docs) | Product decisions solidified; ADR/ARCHITECTURE/PRD/ROADMAP revised |
| **7-C-C1** | Complete | AppShell global residency (panel on all pages; remove project visibility gate) |
| **7-C-C2** | Complete | Global / Project context state (`agentBoundProjectId`, transcript vs results, abandon rules) |
| **7-C-C3** | Complete | Global project query UX (list/filter/metadata/bind + navigate) |
| **7-C-C4** | Complete | Project Search / Ask wiring only when bound |
| **7-C-C5** | Complete | Automated tests + GUI acceptance |

**Done when:**

- Search and Ask AI are no longer separate Header buttons or mutually exclusive dialogs.
- Agent is a docked AppShell panel on **all** main pages (not Modal/Dialog focus-trap); Escape does not default-collapse it.
- Unbound: static help + project list/filter/bind; **no** `search_project` / `ask_ai_about_project`.
- Bound: local hits and Sources navigate via existing openers; panel stays expanded after navigate; no provider → project search still works.
- Entering Writing/Knowledge project syncs bound id; leaving those pages **retains** bound id; Agent project pick updates bound id **and** navigates; user clear / delete / Restore clears invalid context.
- Switch/clear bound project: retain Global Transcript; clear/isolate Project Results; abandon stale project requests.
- Collapse does not clear ephemeral state; restart does not restore conversation; design system unchanged (ADR-027/028).

**Non-goals:** AgentRuntime; tool calling; WRITE/DANGER tools; Proposal/Confirmation Ticket; Global LLM chat channel; chat DB / session persistence; cross-project body search; replacing Writing Properties or Knowledge Detail; new visual language or UI framework.

### 7-D — Provider tool protocol

**Status:** Complete.

**Goal:** Internal ToolCall/Result protocol (include **scope class**: global metadata vs project content); adapter `complete_turn` (name TBD) translating vendor tools; keep `complete()` for Ask; capability flag + degradation to Ask-style Q&A when bound.

**Prerequisites:** 7-B; ADR-029 session/scope amendments (7-C-B4).

**Done when:** Unit tests cover schema validation and adapter translation without requiring live paid calls; Ask path regression green; declarations encode whether a bound/explicit project is required.

**Non-goals:** Full Runtime product UI; WRITE execution.

### 7-E — Read-only Agent Runtime

**Status:** Complete. Implemented in `src-tauri/src/ai/agent/` (Runtime, ToolRegistry, PolicyEngine, in-memory Global Session/Journal, budgets, cancel/abandon). Unbound sessions may use global metadata tools and project-content tools with an explicit `project_id`.

**Goal:** AgentRuntime + ToolRegistry + PolicyEngine (SAFE tools: **global metadata** always; **project content** with explicit `project_id`, focus-locked when bound) + in-memory **Global** Session/Task/Journal with optional `bound_project_id`; budgets; cancel/abandon rules; DB lock not held across HTTP. Design true Global Context LLM dialogue here (not in 7-C).

**Prerequisites:** 7-D; Agent Workspace can host transcript (7-C recommended in parallel or just before).

**Done when:** Multi-turn SAFE tool use answers questions with journal visibility; unbound project-content calls require explicit `project_id` (no invented default); materials cannot grant tools or set bound project; no business row mutations from Agent without Proposal (WRITE/DANGER in later slices).

**Non-goals:** WRITE/DANGER; session SQLite persistence; streaming (optional later).

### 7-F — Confirmed write Agent

**Status:** Complete. `ProposalManager` + one-shot Confirmation Tickets (ADR-030) with args hash, TTL, TOCTOU re-read, and read-back verify. WRITE tools: tag family (`create_tag`, `rename_tag`, `attach_tag_to_entry`, `detach_tag_from_entry`), knowledge metadata (`update_knowledge_entry`, `create_knowledge_entry`). The runtime pauses with `awaiting_confirmation`; confirm/reject resume the loop.

**Goal:** WRITE tools via ProposalManager + Confirmation Ticket (ADR-030); execute through Services; read-back verify; sequential stop-on-first-failure.

**Prerequisites:** 7-E.

**Done when:** At least one WRITE family (e.g. tags or metadata) works end-to-end with confirm/reject/expiry/conflict; Ask path still cannot write.

**Non-goals:** `save_chapter_content`; DANGER deletes; chat history tables.

### 7-G — Protected chapter editing

**Status:** Complete. `edit_chapter_content` builds a before/after + line diff + `sha256` content-hash precondition (ADR-031). Execute re-reads the chapter; any newer body/`updated_at` change yields `conflict` without overwriting. Body apply is only possible through this protected Proposal path.

**Goal:** Implement ADR-031: before/after + diff + hash precondition + confirm; no overwrite on conflict with newer saved content.

**Prerequisites:** 7-F; ADR-031.

**Done when:** Chapter body apply only through protected proposal path; dirty-editor policy documented and enforced.

**Non-goals:** Full revision history table unless a new ADR adds it; Backup as undo substitute.

### 7-H — Dangerous operations

**Status:** Complete. DANGER tools (`delete_tag`, `delete_knowledge_entry`, `delete_chapter`, `delete_project`) build previews via existing preview Services and require extra-gated strong confirmation. FORBIDDEN tools are hard-denied by PolicyEngine.

**Goal:** DANGER tools (deletes/archive/etc.) with preview where available; add missing previews (at least design `preview_delete_project`); restore/key ops default deny or extra-gated.

**Prerequisites:** 7-F.

**Done when:** Policy denies FORBIDDEN; DANGER requires strong confirm; cascade risk visible.

**Non-goals:** Autonomous mass delete; Agent-picked arbitrary filesystem paths.

### 7-I — Session persistence & advanced Agent

**Status:** Complete (streaming optional/deferred). Migration `0009_agent_sessions` persists a single Global Session row with **nullable** `bound_project_id`; commands `agent_load_persisted_session` / `agent_clear_persisted_session`. Streaming and true HTTP abort remain optional follow-ups and do not block acceptance.

**Goal:** Optional persisted **Global** sessions (schema ADR first—**nullable** bound/`project_id`; do not assume per-project-only rows); streaming / true HTTP cancel if not done earlier; advanced assist (summarize/extract) still confirmation-gated for writes.

**Prerequisites:** 7-E; dedicated schema ADR before any `AIConversation` tables.

**Done when:** Persistence and advanced features match accepted ADRs (Global Session + optional project) without breaking core writing/knowledge use when no AI provider is configured.

**Non-goals:** Cloud Agent; multi-device sync; local model runtime (Future Development).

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
