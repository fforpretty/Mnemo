# OPALUS —Current Limitations

**Audience:** Early Access users and contributors.

OPALUS **v0.4.0 Early Access** is a **desktop writing and project knowledge application** for Windows. A Windows x64 installer (`OPALUS_0.4.0_x64-setup.exe`) is intended for distribution via this repository’s **GitHub Releases** once that Release is published. This is **not** a finished commercial product: there is **no code signing**, **no automatic updater**, and **no promise of production-grade support**.

This document lists capabilities that are **out of scope or unfinished today**. Do not treat roadmap ideas elsewhere in the repository as shipped features.

---

## Distribution and platforms

- **Unsigned installers.** Windows SmartScreen may warn on first run.
- **No MSI / MSIX** packages and **no automatic updater**.
- **No macOS or Linux** distribution packages in this release stage.
- Building from source remains supported for contributors.

## Cloud, accounts, and collaboration

- **No cloud sync** and **no multi-device synchronization**.
- **No user accounts** and no hosted backend for your writing data.
- **No collaboration** or shared projects between people.

## Writing and editor

- **No finished word-count or project-progress tracking** as a user-facing feature (columns or placeholders may exist without a complete product workflow).
- **Theme**, **UI language**, **editor preferences** (autosave on/off, delay presets, body size, line spacing, find match-case default), **workspace pane defaults**, and **Agent rail expand-by-default** persist locally (for example via `localStorage`) and **do change runtime behavior**. They are **not** stored in the SQLite `AppSettings` table yet and are **not** included in database backup/restore; wiping browser/webview storage or using a fresh profile resets them independently of the database.
- Autosave delay is limited to **presets** (1s / 2s / 5s / 10s); there is no free-form millisecond control.
- Keyboard shortcuts are **fixed** in this Early Access build (not user-remappable).
- Autosave reduces risk of loss but **does not guarantee** that every keystroke survives a crash or forced process kill. Prefer an explicit save when you change something important.
- PDF **export** is plain-text oriented; PDF/Word **import** discards layout, images, and complex structure.

## Knowledge

- Knowledge entries are **scoped to a single project**. There is no cross-project shared library.
- Built-in knowledge type names are **English only** in the UI (`Character`, `Location`, `Event`, `Object`, `Organization`, `World Rule`).

## Search

- There is **no** separate header Search dialog. Search is exposed through the **Agent** rail.
- Search is **keyword-based** (`LIKE` substring matching), not semantic or vector search.
- The search UI path is **query-only** for the current / named project. **Type and tag filters are not available in the UI** (even if related APIs exist for other callers).
- Results are capped (about **100** merged hits). Search is not a full-text index product.

## Text import

- Import targets **writing chapters** only (not knowledge entries).
- Supported inputs: **.txt**, **.md** / **.markdown**, **.docx**, **.pdf**, and paste. Other formats (epub, rtf, — are out of scope.
- Writing Import supports **multi-file** selection into one volume (order preserved). Agent attach remains **one file** at a time.
- **.docx** / **.pdf** extraction is **lossy**: styles, images, tables, and complex layout are discarded; you get plain paragraph text. Some PDFs (scanned images, uncommon CJK encodings) may yield little or no text.
- Size caps apply **per file** (about **5 MiB** raw / **500k** characters after parse). Oversized files are rejected.
- Staged imports for Agent live **in memory** (about one hour TTL) and are cleared on app restart.
- The Agent **cannot** read arbitrary filesystem paths; only content you staged via Import UI or Agent attach.

## PDF export

- Export is **plain-text oriented**: Markdown is lightly stripped; there is no full typesetting, images, or custom print CSS.
- Glyphs depend on a Windows system font when one can be loaded; otherwise Latin builtin Helvetica is used and some CJK characters may be missing.

## Agent (docked multi-chat rail)

- There is **no** separate Ask AI header dialog. Read-only Q&A and search both go through the **Agent**.
- Chapter context chips (up to three) attach **saved** chapter bodies only; they are **not** persisted across app restart and do **not** include unsaved drafts. There is no `@` mention grammar yet.
- Context for ask/search uses **persisted** project content only. **Unsaved editor drafts are not included.**
- Streaming responses are **not** a finished product feature in this Early Access build.
- Agent model features need a configured OpenAI-compatible provider. Remote providers require network access. OPALUS itself does not ship a local model runtime.
- Related materials may be sent to **the provider URL you configured**. Treat that as leaving your machine when the endpoint is not loopback.
- The Agent **auto-applies** WRITE changes (tags, knowledge, chapter bodies, staged imports) and shows a review strip so you can **undo** (persisted about 7 days). Chapter-body edits fail closed if the saved chapter changed underfoot.
- **DANGER** deletes still require strong confirmation before execution and are not Agent-undoable afterward.
- Multi-chat sessions are **local SQLite rows**.
- Restore of a database backup **clears** Agent chat sessions.
- The ask-style fallback path (when tools are unavailable) does not apply WRITE/DANGER mutations.

## Backup, restore, and uninstall

- Backup and restore are **manual** (Settings →Data). There is no schedule, backup catalog, or cloud backup.
- Backup will **not overwrite** an existing destination file; choose a new path.
- Backup publish uses a fail-closed step that may **fail on some volumes** (for example certain FAT/exFAT or network locations that cannot hard-link). Prefer a normal local NTFS folder you control.
- Uninstall **keeps app data by default**. Choosing “delete application data—**typically removes** the app’s Roaming and LocalAppData folders for the bundle identifier (including the local database and usual log folders). This is the installer’s expected behavior, not a guarantee re-verified on every machine. **API keys in Windows Credential Manager are not automatically removed** by uninstall.

## What this document is not

- It is **not** a commitment that any listed gap will ship next.
- It is **not** a substitute for reading `USER_GUIDE.md` for how shipped features actually behave.

For how to use what *does* work today, see [`USER_GUIDE.md`](./USER_GUIDE.md). For what changed in this Early Access build, see [`RELEASE_NOTES.md`](./RELEASE_NOTES.md).
