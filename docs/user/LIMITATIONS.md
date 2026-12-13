# OPALUS — Current Limitations

**Audience:** Developers and early adopters who build and run OPALUS themselves.

OPALUS is a **local-first writing and project knowledge application** that you can build and deploy yourself. It is **not** a formally released product. There is no public installer download, no signed distribution channel, and no promise of production-grade support.

This document lists capabilities that are **out of scope or unfinished today**. Do not treat roadmap ideas elsewhere in the repository as shipped features.

---

## Distribution and platforms

- **No formal public release.** Windows NSIS packaging has been verified technically in development. That does **not** mean an official download or store listing exists.
- **No code signing** and no publisher identity for installers.
- **No MSI / MSIX** packages and **no automatic updater**.
- **No macOS or Linux** distribution packages in this project stage.
- Building from source (and optionally bundling yourself) is the intended way to run OPALUS right now.

## Cloud, accounts, and collaboration

- **No cloud sync** and **no multi-device synchronization**.
- **No user accounts** and no hosted backend for your writing data.
- **No collaboration** or shared projects between people.

## Writing and editor

- **No finished word-count or project-progress tracking** as a user-facing feature (columns or placeholders may exist without a complete product workflow).
- **Theme, language, and autosave-delay controls** on the Settings page are **placeholders**. They are not persisted and do not change runtime behavior.
- Autosave reduces risk of loss but **does not guarantee** that every keystroke survives a crash or forced process kill. Prefer an explicit save when you change something important.

## Knowledge

- Knowledge entries are **scoped to a single project**. There is no cross-project shared library.
- Built-in knowledge type names are **English only** in the UI (`Character`, `Location`, `Event`, `Object`, `Organization`, `World Rule`).

## Search

- Search is **keyword-based** (`LIKE` substring matching), not semantic or vector search.
- The search UI is **query-only** for the current project. **Type and tag filters are not available in the UI** (even if related APIs exist for other callers).
- Results are capped (about **100** merged hits). Search is not a full-text index product.

## Ask AI

- Ask AI is **read-only Q&A**. It does **not** write back into chapters or knowledge entries and does **not** automatically modify your drafts.
- The **Agent** can *propose* changes (tags, knowledge metadata, chapter bodies) and dangerous operations (deletes), but **nothing is applied without your explicit confirmation**. Chapter-body edits show a before/after diff and fail closed if the chapter changed since the proposal (no overwriting newer edits). The ask path itself never writes.
- Context is built from **persisted** project content only. **Unsaved editor drafts are not included.**
- There is **no conversation history** and **no streaming** responses in the current UI.
- Ask AI needs a configured OpenAI-compatible provider. Remote providers require network access. OPALUS itself does not ship a local model runtime.
- Related materials may be sent to **the provider URL you configured**. Treat that as leaving your machine when the endpoint is not loopback.

## Backup, restore, and uninstall

- Backup and restore are **manual** (Settings → Data). There is no schedule, backup catalog, or cloud backup.
- Backup will **not overwrite** an existing destination file; choose a new path.
- Uninstall (when using an NSIS installer you built) **keeps app data by default**. According to the NSIS uninstaller behavior, choosing “delete application data” **typically removes** the app’s Roaming and LocalAppData folders for the bundle identifier (including the local database and usual log folders). This is the installer’s expected behavior, not a guarantee re-verified on every machine. **API keys in Windows Credential Manager are not automatically removed** by uninstall.

## What this document is not

- It is **not** a commitment that any listed gap will ship next.
- It is **not** a substitute for reading `USER_GUIDE.md` for how shipped features actually behave.

For how to use what *does* work today, see [`USER_GUIDE.md`](./USER_GUIDE.md).
