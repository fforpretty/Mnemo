# OPALUS

**Version 0.2.0** — local-first desktop writing workspace for novelists and long-form writers.

OPALUS keeps projects, chapters, and project knowledge in a SQLite database on your machine. There is no OPALUS cloud account and no built-in sync. Drafts and worldbuilding stay under your control.

## Status

OPALUS is under **active development**. It is usable for early adopters who build from source, but it is **not a formally released product**.

- No official public installer download or signed distribution channel
- Windows-first (Tauri 2 + WebView2)
- Engineering NSIS bundles work; produce your own if you need an installer artifact

Known gaps and non-goals: [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md).

## What’s in 0.2.0

### Writing

- Projects, volumes, and nested chapters with a Markdown editor and autosave
- Cream Gallery workbench UI: immersive writing shell, outline rail, related-knowledge pane
- Drag-and-drop reorder for volumes and sibling chapters
- Import drafts from **.txt**, **.md**, **.docx**, **.pdf**, or paste (Word/PDF → plain text)
- Export a project or a single chapter to **PDF** (plain-text oriented; system CJK fonts when available)

### Knowledge

- Built-in and custom knowledge types, entries, tags, and relationships
- Chapter ↔ knowledge links from the writing workspace

### Agent (always-on rail)

- Multi-chat sessions persisted in local SQLite (create / switch / delete chats)
- Ask about any project by name (no project “bind” step)
- Attach a file or paste a long block; Agent can propose imports and other writes
- Confirmed WRITE / DANGER proposals only — nothing is applied without your confirmation
- After a confirmed mutation, Writing / Home / Knowledge refresh so new content appears without remounting the page

### Search, AI Q&A, data ops

- Keyword search within the current project
- Optional read-only **Ask AI** via an OpenAI-compatible provider (saved materials only; does not auto-edit drafts)
- Manual **backup / restore** of the local database from Settings
- API keys in Windows Credential Manager (not plaintext in SQLite)

Core writing and knowledge work offline. Ask AI / Agent LLM calls need a configured provider (and network when that provider is remote).

## User docs

| Doc | Purpose |
|-----|---------|
| [`docs/user/USER_GUIDE.md`](docs/user/USER_GUIDE.md) | Writing, Knowledge, Agent, Search, Ask AI, Backup/Restore |
| [`docs/user/TROUBLESHOOTING.md`](docs/user/TROUBLESHOOTING.md) | Build, startup, database, backup/restore, AI issues |
| [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md) | Explicit non-goals and unfinished areas |

## Developer setup

**Stack:** React + TypeScript (Vite) frontend · Tauri 2 + Rust + SQLite (`rusqlite`, bundled) backend.

**Prerequisites (typical):**

- [Node.js](https://nodejs.org/) (npm)
- [Rust](https://rustup.rs/) with the Windows **MSVC** toolchain
- WebView2 runtime on the machine that runs the app

```bash
npm install
npm run tauri dev
```

**Release / NSIS build** (your own deployment—not a public release channel):

```bash
npm install
npm run tauri build
```

With the default target directory, artifacts usually appear at:

- `src-tauri/target/release/opalus.exe`
- `src-tauri/target/release/bundle/nsis/OPALUS_0.2.0_x64-setup.exe` (when NSIS bundling succeeds)

If `CARGO_TARGET_DIR` is set, look under that directory’s `release/` tree instead.

Installer builds use WebView2 **downloadBootstrapper**: installing on a PC without WebView2 may require network access. This repo does not ship code signing, MSI/MSIX, CI publish, or an in-app updater.

### Useful scripts

| Command | Purpose |
|---------|---------|
| `npm run tauri dev` | Dev app with hot reload |
| `npm run typecheck` | TypeScript check |
| `npm run test` | Frontend Vitest suite |
| `npm run tauri build` | Production frontend + Rust binary / NSIS |

Rust tests: `cargo test --lib` from `src-tauri/`.

## Data and privacy

- **Database (Windows):** `%APPDATA%\com.opalus.app\opalus.sqlite`
- **Logs (typical):** `%LOCALAPPDATA%\com.opalus.app\logs\`
- Writing and knowledge stay in the local SQLite file
- **Ask AI / Agent** send only materials that enter the prompt (saved project content and staged imports you attached) to **the provider URL you configure**. Unsaved editor drafts are not included in Ask AI context
- **API keys** live in the **Windows Credential Manager**. Clear them from Settings when possible; uninstall does not reliably remove credential-store entries

## Repository layout

- `src/` — React UI (Cream Gallery design system in `src/styles.css`)
- `src-tauri/` — Rust, SQLite, Tauri commands, migrations
- `docs/` — PRD, architecture, ADRs, roadmap; `docs/user/` for product guides
- `design-system/opalus/` — design tokens / product visual notes
- `LICENSE` — MIT

Contributor-oriented history lives under `docs/` (`DECISIONS.md`, `ROADMAP.md`, `ARCHITECTURE.md`). Prefer **user** docs for product behavior; prefer ADRs/roadmap when changing the system.

Issues and PRs that respect local-first data safety and the limitations list are welcome. Do not paste API keys, full manuscripts, or live databases into public reports.

## License

[MIT](LICENSE)
