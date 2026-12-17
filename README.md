# OPALUS

[English](README.md) | [简体中文](README.zh-CN.md)

**v0.3.5 Early Access** — a desktop writing and knowledge workspace for novelists and long-form writers.

OPALUS helps you manage projects, chapters, and worldbuilding in one place. When you want help, configure your own OpenAI-compatible model provider and use the docked **Agent** rail to search, ask, and propose changes that apply only after you confirm.

<p align="center">
  <img src="assets/brand/opalus-mark.png" alt="OPALUS mark" width="128" />
</p>

## Status (Early Access)

- **OPALUS v0.3.5 Early Access** for **Windows x64**
- Windows installer: **`OPALUS_0.3.5_x64-setup.exe`** (distributed from this repository’s **GitHub Releases** when the v0.3.5 Release is published)
- **No code signing** yet — Windows SmartScreen may warn on first run
- **No** cloud sync, user accounts, or automatic updater
- Core **Writing** and **Knowledge** work **offline**
- **Agent** model features need a configured AI provider (and network when that provider is remote)

Known gaps: [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md).

## Features

### Writing

- Projects, volumes, and nested chapters with a Markdown editor and autosave
- Find & replace (**Ctrl+F** / **Ctrl+H**), undo/redo, and in-app context menus (cut/copy/paste, add selection to Agent, open matching knowledge entries)
- Outline rail with drag-and-drop reorder (including moving chapters across volumes)
- Import drafts from **.txt**, **.md**, **.docx**, **.pdf**, or paste (Word/PDF → plain text)
- Export a project or a single chapter to **PDF** (plain-text oriented; system CJK fonts when available)

### Knowledge

- Built-in and custom knowledge types, entries, tags, and relationships
- Project **relationship graph** column; chapter ↔ knowledge links from the writing workspace
- Destructive deletes confirm in the app UI before running

### Agent (docked rail)

- Multi-chat sessions stored in local SQLite (create / switch / delete)
- Ask about any project by name, and search saved chapters and knowledge inside a project
- Can **open** a project, chapter, or knowledge entry in the matching workspace view
- Attach a file or paste a long block; Agent can propose imports and other writes
- **WRITE** applies with an undo review strip; **DANGER** still requires strong confirmation

### Data

- Manual **backup / restore** of the local database from Settings (restore confirms in-app)
- API keys in **Windows Credential Manager** (not plaintext in SQLite)

## Install (Windows x64)

1. Open this repository’s **GitHub Releases** page and select the **v0.3.5** Release (once published).
2. Download **`OPALUS_0.3.5_x64-setup.exe`**.
3. Run the installer. If **SmartScreen** appears (“Windows protected your PC”), choose **More info** → **Run anyway** only if you trust this Release from the official repository.
4. First launch creates the local database under `%APPDATA%\com.opalus.app\`.

### System requirements

- Windows **x64**
- **WebView2** runtime (Edge WebView2). Installers use Tauri’s **download bootstrapper**: if WebView2 is missing, the first install may need **network access** to obtain it.
- Optional: network access for remote AI providers

### Uninstall

- Default uninstall **keeps** application data (including the database).
- Choosing **delete application data** typically removes Roaming/LocalAppData for `com.opalus.app` (database and usual logs) — treat that as destructive.
- **API keys in Credential Manager are not reliably removed** by uninstall. Clear keys in Settings first when possible.

## Privacy & security

- **Database:** `%APPDATA%\com.opalus.app\opalus.sqlite`
- **Logs (typical):** `%LOCALAPPDATA%\com.opalus.app\logs\`
- Writing and knowledge stay in the local SQLite file
- **Agent** sends only materials that enter the prompt (saved project content and staged imports you attached) to **the provider URL you configure**
- Unsaved editor drafts are not included in model context by default
- **API keys** live in the **Windows Credential Manager** (`com.opalus.app.ai-provider`)

Do not paste API keys, full manuscripts, or live databases into public issues.

## Known limitations (summary)

- Unsigned installer; SmartScreen warnings are expected
- No macOS/Linux packages in this release
- No cloud sync, accounts, collaboration, or auto-update
- Agent project lookup is keyword/`LIKE`, not semantic search
- PDF import/export is lossy / plain-text oriented
- Agent mutations apply only after your confirmation

Full list: [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md).

## What’s new in v0.3.5

Editor context menus, find/replace, undo/redo, in-app delete/restore confirms, graph focus dimming fix, Agent UI open/navigation tools, and Home recent list capped at 5. Full notes: [`docs/user/RELEASE_NOTES.md`](docs/user/RELEASE_NOTES.md).

## User docs

| Doc | Purpose |
|-----|---------|
| [`docs/user/RELEASE_NOTES.md`](docs/user/RELEASE_NOTES.md) | Release highlights (EN + 中文) for GitHub Releases |
| [`docs/user/USER_GUIDE.md`](docs/user/USER_GUIDE.md) | Install, Writing, Knowledge, Agent, Backup/Restore |
| [`docs/user/TROUBLESHOOTING.md`](docs/user/TROUBLESHOOTING.md) | Install, WebView2, SmartScreen, database, AI, backup/restore |
| [`docs/user/LIMITATIONS.md`](docs/user/LIMITATIONS.md) | Explicit non-goals and unfinished areas |
| [`docs/user/screenshots/`](docs/user/screenshots/) | UI screenshots for this Early Access build |

## Build from source (developers)

**Stack:** React + TypeScript (Vite) · Tauri 2 + Rust + SQLite.

```bash
npm install
npm run tauri dev
```

Release / NSIS build:

```bash
npm install
npm run tauri build
```

Typical artifacts:

- `src-tauri/target/release/opalus.exe`
- `src-tauri/target/release/bundle/nsis/OPALUS_0.3.5_x64-setup.exe`

| Command | Purpose |
|---------|---------|
| `npm run tauri dev` | Dev app |
| `npm run typecheck` | TypeScript check |
| `npm run test` | Frontend Vitest suite |
| `npm run tauri build` | Production binary / NSIS |

Rust tests: `cargo test --lib` from `src-tauri/`.

## Bug reports, feedback, contributing

- **Bugs / feedback:** open a GitHub Issue on this repository. Include OPALUS version, Windows version, and redacted steps. Do **not** attach API keys or private manuscripts.
- **Security-sensitive reports:** prefer a private channel to the maintainers when available; never post live credentials.
- **Contributions:** PRs that respect user data safety and [`LIMITATIONS.md`](docs/user/LIMITATIONS.md) are welcome. Prefer user docs for product behavior; prefer ADRs/roadmap under `docs/` when changing the system.

## License

[MIT](LICENSE)
