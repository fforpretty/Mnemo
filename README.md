# Mnemo

Mnemo is a **local-first** desktop app for novelists and long-form writers. It keeps writing projects, chapters, and project knowledge on your own machine—so drafts and worldbuilding stay under your control instead of living only in someone else’s cloud.

The name is short for **Mnemosyne**, the Greek Titaness of memory and mother of the Muses: a reminder that creative memory belongs with the writer.

## Development status

Mnemo is under **active development**. It is **not a formally released product**.

- There is **no official public installer download**.
- Current users are expected to **build and deploy from source** (and optionally produce their own Windows bundle).
- Windows **NSIS packaging has been verified in engineering builds**. That proves the project *can* be bundled; it does **not** mean a stable public release, signed distribution, or production support channel exists.

For what is unfinished or out of scope, see [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md).

## Features (implemented today)

- **Writing workspace** — projects, volumes, hierarchical chapters, Markdown editing with autosave
- **Project knowledge base** — built-in and custom types, entries, tags, relationships, chapter↔knowledge links
- **Keyword search** — within the current project (not semantic/vector search)
- **Read-only project AI Q&A** — optional OpenAI-compatible provider; answers grounded in **saved** project materials with source links (does not auto-edit your drafts)
- **Local backup / restore** — manual snapshots from Settings; restore replaces the local database after confirmation

Core writing and knowledge work offline. Ask AI needs a configured provider (and network when that provider is remote). First-time WebView2 setup on a machine without the runtime may also need network access.

## User documentation

| Doc | Purpose |
|-----|---------|
| [`docs/user/USER_GUIDE.md`](docs/user/USER_GUIDE.md) | How to use Writing, Knowledge, Search, Ask AI, Backup/Restore |
| [`docs/user/TROUBLESHOOTING.md`](docs/user/TROUBLESHOOTING.md) | Build, startup, database, backup/restore, and AI issues |
| [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md) | Explicit non-goals and unfinished areas |

## Developer setup

**Stack:** React + TypeScript (Vite) frontend, Tauri 2 + Rust + SQLite (`rusqlite`, bundled) backend. Windows-first.

**Prerequisites (typical):**

- [Node.js](https://nodejs.org/) (npm)
- [Rust](https://rustup.rs/) with the Windows **MSVC** toolchain
- WebView2 runtime on the machine that runs the app

```bash
npm install
npm run tauri dev
```

**Release / NSIS build** (for your own deployment—not a public release channel):

```bash
npm install
npm run tauri build
```

With the default target directory, artifacts usually appear at:

- `src-tauri/target/release/mnemo.exe`
- `src-tauri/target/release/bundle/nsis/Mnemo_0.1.0_x64-setup.exe` (when NSIS bundling succeeds)

If `CARGO_TARGET_DIR` is set, look under that directory’s `release/` tree instead.

Installer builds use WebView2 **downloadBootstrapper**: installing on a PC without WebView2 may require network access. This repo does not ship code signing, MSI/MSIX, CI publish, or an in-app updater.

## Data and privacy

- **Database (Windows):** `%APPDATA%\com.mnemo.app\mnemo.sqlite`
- **Logs (typical):** `%LOCALAPPDATA%\com.mnemo.app\logs\`
- Writing and knowledge stay in the local SQLite file. There is no Mnemo cloud account or built-in sync.
- **Ask AI** sends only **already saved** project snippets that were selected into the prompt to **the provider URL you configure**. Unsaved editor drafts are not included. The assistant does not automatically modify chapters or knowledge entries.
- **API keys** are stored in the **Windows Credential Manager** (not as plaintext in SQLite). Clear keys from Settings when possible; uninstall does not reliably remove credential-store entries.

More detail: [`docs/user/USER_GUIDE.md`](docs/user/USER_GUIDE.md).

## Project layout and contribution

High-level layout:

- `src/` — React UI
- `src-tauri/` — Rust, SQLite, Tauri commands, migrations
- `docs/` — engineering notes (PRD, architecture, ADRs, roadmap) and `docs/user/` guides
- `LICENSE` — MIT

Contributor-oriented design history lives under `docs/` (for example `DECISIONS.md`, `ROADMAP.md`). Prefer the **user** docs above for product behavior; prefer ADRs/roadmap when changing the system.

Issues and PRs that respect local-first data safety and the limitations list are welcome. Do not paste API keys, full manuscripts, or live databases into public reports.

## License

[MIT](LICENSE)
