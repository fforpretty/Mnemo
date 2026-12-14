# OPALUS — User Guide (early build)

**Audience:** Developers and early adopters who build and run OPALUS themselves.

OPALUS is a **local-first writing and project knowledge application**. You organize novels (or other long-form work) with volumes and chapters, keep worldbuilding in a project knowledge base, search your own materials, and optionally ask an AI provider questions grounded in **saved** project content.

This guide describes **behavior that exists in the current codebase**. OPALUS is **not yet a formally released product**. There is no official public installer download. See [`LIMITATIONS.md`](./LIMITATIONS.md) for what is out of scope.

---

## 1. What is OPALUS?

OPALUS helps you:

- Manage **projects**, **volumes**, and hierarchical **chapters** with a Markdown editor.
- Maintain **knowledge entries** (characters, places, and more), **tags**, and **relationships**, including links between chapters and knowledge.
- **Search** within the current project.
- **Ask AI** (optional) using an OpenAI-compatible provider you configure, with citations back to materials that were included in the prompt.
- **Back up and restore** your local database from Settings.

Your writing and knowledge live in a **local SQLite database** on your machine. There is no OPALUS cloud account and no built-in sync.

---

## 2. Getting Started

### Build and run yourself

At this stage you are expected to:

1. Install the usual desktop build tools (Node.js, Rust/MSVC on Windows).
2. Clone the repository and install dependencies (`npm install`).
3. Run in development with `npm run tauri dev`, or produce your own release/bundle with `npm run tauri build` if you need an installer artifact.

**This project does not provide a formal public release download.** Any NSIS package you produce is for your own deployment and testing, not an official product channel.

### First launch and data location

On first successful start, OPALUS opens (or creates) a database under the application data directory:

- Windows: `%APPDATA%\com.opalus.app\opalus.sqlite`  
  (typically `C:\Users\<you>\AppData\Roaming\com.opalus.app\opalus.sqlite`)

Logs (when file logging starts) usually go under Local AppData, for example:

- `%LOCALAPPDATA%\com.opalus.app\logs\`

### Create a project and open a workspace

1. Create a project from the writing/knowledge project flows in the app.
2. Open **Writing** to work with volumes and chapters, or **Knowledge** for entries and structure.
3. Select the project in the workspace so Search and Ask AI can bind to that project.

---

## 3. Writing

### Projects, volumes, and chapters

- **Projects** hold one writing world of work. You can create, rename, and archive projects (archived projects limit writes).
- **Volumes** group chapters inside a project.
- **Chapters** can be nested. The editor stores Markdown in the chapter’s saved `content`.

### Markdown editing and saving

- Edit chapter text in the built-in Markdown editor.
- While you type, OPALUS **autosaves after a short idle delay**. It also saves when you switch chapters or leave the writing workspace through the normal leave flow (including prompts when there are unsaved changes).
- **Ctrl+S** (or **Meta+S**) triggers the same save path when a workspace save handler is active and a save is allowed (see [Keyboard Shortcuts](#8-keyboard-shortcuts)).

Autosave lowers the chance of losing work; it is **not** a guarantee against crash or forced quit before the last save finishes. For important edits, use **Ctrl+S** and wait for a successful save.

### Importing text into chapters

With a writable project open in Writing:

1. In the volume/chapter rail, choose **Import**.
2. Pick a **.txt**, **.md**, **.docx**, or **.pdf** file, or paste text into the Paste tab.
3. Choose the target volume. Optionally split Markdown by `#` / `##` headings into multiple chapters.
4. Review the preview, then confirm. OPALUS creates the chapter(s) and opens the first one when possible.

PDF and Word imports keep **plain text only** (no layout, images, or styles).

### Exporting to PDF

In the volume/chapter rail:

- **Export** writes the whole project (volumes and chapters in order) to a `.pdf` you choose.
- On a chapter row, the download icon exports **that chapter** only.

Export uses a system Chinese-capable font when available (for example SimHei / YaHei on Windows). Markdown markers are lightly stripped for readability; this is not a typeset print pipeline.

The **Agent** panel is a Cursor-style multi-chat column: create or switch chats in the session list, then ask about any project (name it; no project “bind” step). You can **Attach file**, or paste a long block (about **500+** characters)—OPALUS stages that paste automatically. Ask the Agent to import into a project/volume; it must show a confirmation proposal before chapters are created. The Agent cannot open arbitrary disk paths—only dialog-selected or auto-staged pasted content.

Word-count and progress dashboards are **not** finished product features yet.

---

## 4. Knowledge

### Built-in types (English names)

Built-in types are global and read-only. The UI shows these **English** names:

| Name | Role (from seed description) |
|------|------------------------------|
| **Character** | People in the story |
| **Location** | Places |
| **Event** | Events |
| **Object** | Important items |
| **Organization** | Groups and factions |
| **World Rule** | Rules of the fictional world |

There is no separate Chinese label layer for these names in the UI today.

### Custom types, entries, tags, and relationships

- **Custom knowledge types** are per project. You can define schema fields of type `text`, `textarea`, `number`, or `boolean`, then edit those values on entries of that type.
- **Entries** belong to one project and one type (built-in or custom).
- **Tags** are per project and can be attached to knowledge entries.
- **Relationships** can connect knowledge entries to each other and connect **chapters** with **knowledge entries**, within the same project.

---

## 5. Search

Search looks at the **currently selected workspace project** only.

### Fields

- **Chapters:** `title`, `content`
- **Knowledge entries:** `name`, `summary`, `content`

Matching is **keyword / substring** based, not semantic search.

### Results and filters

- Merged results are capped at about **100** hits (chapters are preferred in ordering).
- The search UI currently sends **only a text query**. **There are no type or tag filters in the Search UI.**

### Opening Search

- With a project selected, **Ctrl+K** opens Search (or focuses the search field if it is already open). See [Keyboard Shortcuts](#8-keyboard-shortcuts).
- Choosing a result opens the matching chapter or knowledge entry in the appropriate workspace.

---

## 6. Ask AI

### Provider setup

1. Open **Settings → AI Provider**.
2. Create or edit an OpenAI-compatible provider (display name, base URL, model).
3. Set an API key. The key is stored in the **Windows Credential Manager** (service name used by OPALUS: `com.opalus.app.ai-provider`). The app shows whether a key is saved; it does **not** show the secret again.
4. Enable the provider you want to use (at most one enabled provider in the current design).

You can **Clear key** from the provider row in Settings when a key is saved. Deleting a provider configuration also tries to remove its credential. If clearing fails (for example the credential store is unavailable), use **Windows Credential Manager** to remove leftover entries after uninstall or failed clears.

### What Ask AI uses

- Ask AI searches and loads **already saved** chapter and knowledge content from the database for the current project.
- **Unsaved editor changes are not included** in the prompt. Save first if you need the AI to see recent edits.
- The reply can list **sources** that were actually inserted into the model context. You can open those chapters or entries from the UI.
- Ask AI is **read-only**: it does **not** automatically edit chapters or knowledge entries.

### Privacy and network

- Materials included in the prompt are sent to **the base URL you configured**. Remote providers leave your machine over the network.
- Loopback/local compatible servers may be used when configured for local HTTP as allowed by the app’s provider rules.
- Closing the dialog abandons late UI updates; it does not promise to cancel an in-flight HTTP request.

---

## 7. Backup and Restore

Open **Settings → Data**.

### Backup

1. Choose **Backup**.
2. Pick a destination file path that **does not already exist**.
3. If the file already exists, backup **fails without overwriting** it.

Backup creates a consistent copy of the live database. Prefer keeping backups outside the install folder, in a place you control.

### Restore

1. Choose **Restore** and select a backup file.
2. Confirm the warning: restore **replaces your current local database**.
3. Stay on Settings while restore runs. Navigation away is blocked during an in-flight restore.
4. On **success**, you remain on **Settings**, the workspace **project selection is cleared**, and search/Ask AI dialogs are closed. Pick a project again before continuing to write.

If restore validation fails, or the app reports that the database could not be recovered, follow the on-screen message. Do not assume the database was restored safely when the UI says otherwise.

### Uninstall and leftover data

If you use an NSIS installer you built yourself:

- **Default uninstall keeps application data** (including the database under `%APPDATA%\com.opalus.app\`).
- If you explicitly choose to **delete application data**, according to the NSIS uninstaller behavior this **typically removes** the app’s Roaming and LocalAppData folders for `com.opalus.app` (database and usual logs). Treat that as the installer’s expected destructive option—not a guarantee re-verified on every machine in this guide.
- **API keys in Windows Credential Manager are not removed by uninstall.** Clear keys in Settings before uninstall when possible, or remove leftovers in Credential Manager afterward.

---

## 8. Keyboard Shortcuts

These shortcuts are **in-app** behaviors while OPALUS is focused. They are not global OS hotkeys.

| Shortcut | Behavior | When it applies |
|----------|----------|-----------------|
| **Ctrl+S** / **Meta+S** | Requests save on the active Writing or Knowledge save handler | Workspace save source is registered; ignored during IME composition; if a modal dialog layer is open, the browser “Save Page” action is blocked but content save is not run |
| **Ctrl+K** | Opens project Search, or focuses the search field if Search is already open | A workspace project must be selected; **Ctrl only** (Meta+K is not treated as this shortcut); ignored while other modal dialogs are on top (except Ask AI, which yields to opening Search) |
| **Escape** | Dismisses the topmost app dialog (Search, Ask AI, forms, etc.) | Only the top dialog layer; busy dialogs may swallow Escape without closing |

---

## Related documents

- [`LIMITATIONS.md`](./LIMITATIONS.md) — what is not supported yet
- Repository `README.md` — project overview and developer build commands
- Engineering docs under `docs/` (PRD, ADR, roadmap) — design history for contributors; not a substitute for this guide
