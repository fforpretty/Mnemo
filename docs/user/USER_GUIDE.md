# OPALUS —User Guide

**Audience:** Early Access users installing from GitHub Releases, and developers who build from source.

OPALUS is a **desktop writing and project knowledge application**. You organize novels (or other long-form work) with volumes and chapters, keep worldbuilding in a project knowledge base, and optionally use the docked **Agent** rail with materials grounded in **saved** project content.

This guide describes **behavior that exists in OPALUS v0.4.0 Early Access**. See [`LIMITATIONS.md`](./LIMITATIONS.md) for what is out of scope.

---

## 1. What is OPALUS?

OPALUS helps you:

- Manage **projects**, **volumes**, and hierarchical **chapters** with a Markdown editor (find/replace, undo/redo, and in-app context menus).
- Maintain **knowledge entries** (characters, places, and more), **tags**, **relationships**, and a project **relationship graph** column.
- Use the docked **Agent** rail to search saved content, ask questions, open locations in the UI, and (with confirmation) propose writes.
- Toggle the **navigation** and **Agent** rails from the page header or Writing/Knowledge toolbars (same icon-button pattern as outline/properties).
- **Back up and restore** your local database from Settings (restore asks for confirmation in the app UI).

Your writing and knowledge live in a **local SQLite database** on your machine. There is no OPALUS cloud account and no built-in sync.

OPALUS is **not** an AI novel generator and **not** a cloud collaboration product. There is **no** separate Ask AI header dialog; Q&A and search live in the **Agent** panel.

Release notes: [`RELEASE_NOTES.md`](./RELEASE_NOTES.md).

---

## 2. Getting Started

### Install from GitHub Releases (recommended for most users)

When a **v0.4.0** GitHub Release is published for this repository:

1. Open the repository’s **Releases** page on GitHub.
2. Download **`OPALUS_0.4.0_x64-setup.exe`** (Windows x64).
3. Run the installer.

**SmartScreen (unsigned installer):** OPALUS Early Access builds are **not code-signed**. Windows may show **“Windows protected your PC—*. If you downloaded the file from this project’s official GitHub Release, you can choose **More info** →**Run anyway**. Do not run installers from unknown mirrors.

**WebView2:** The desktop UI needs the **WebView2** runtime. The NSIS installer uses Tauri’s **download bootstrapper**. If WebView2 is missing, the first install may need **network access** to download it. Offline machines without WebView2 already installed may fail until WebView2 is installed manually.

### Build and run from source (developers)

1. Install Node.js, Rust (Windows **MSVC** toolchain), and ensure WebView2 is available.
2. Clone the repository and run `npm install`.
3. Development: `npm run tauri dev`. Release bundle: `npm run tauri build`.

### First launch and data location

On first successful start, OPALUS opens (or creates) a database under:

- Windows: `%APPDATA%\com.opalus.app\opalus.sqlite`  
  (typically `C:\Users\<you>\AppData\Roaming\com.opalus.app\opalus.sqlite`)

Logs (when file logging starts) usually go under:

- `%LOCALAPPDATA%\com.opalus.app\logs\`

### Create a project and open a workspace

1. Create a project from the Writing or Knowledge project flows.
2. Open **Writing** for volumes and chapters, or **Knowledge** for entries and structure.
3. Select a project when you want Writing / Knowledge editors scoped to that work. The **Agent** can also address projects by name without a separate “bind—step.

---

## 3. Writing

### Projects, volumes, and chapters

- **Projects** hold one body of work. You can create, rename, and archive projects (archived projects limit writes).
- **Volumes** group chapters inside a project.
- **Chapters** can be nested. The editor stores Markdown in the chapter’s saved `content`.
- Drag the grip on a volume or chapter row to **reorder**. Drop a chapter on another volume’s header (or empty volume area) to **move it across volumes** (subtree moves with it).

### Markdown editing and saving

- Edit chapter text in the built-in Markdown editor.
- While you type, OPALUS **autosaves after a short idle delay** when autosave is enabled in Settings. It also saves when you switch chapters or leave the writing workspace through the normal leave flow (including prompts when there are unsaved changes).
- **Ctrl+S** (or **Meta+S**) triggers the same save path when a workspace save handler is active.
- **Undo / redo** are available for chapter edits (editor history).
- Right-click the editor for an **in-app context menu** (cut / copy / paste / select all, find, replace, add selection to Agent chat). If the selection matches a knowledge entry name in the project, **Open in Knowledge** appears.

Autosave lowers the chance of losing work; it is **not** a guarantee against crash or forced quit before the last save finishes. For important edits, use **Ctrl+S** and wait for a successful save.

Theme (light / dark / system) and UI language (zh-Hans / en-US) are configurable in Settings and persist locally. Editor preferences (autosave on/off and delay presets, body text size, line spacing, find match-case default), workspace pane defaults, and Agent rail expand-by-default also persist locally on this computer. They are **not** included in database backup/restore.

### Find and replace

In an open chapter editor:

1. Press **Ctrl+F** (find) or **Ctrl+H** (replace), or use the context menu.
2. Enter the query (optional: match case). Use previous / next to move between matches.
3. In replace mode, set the replacement text, then **Replace** or **Replace all**.

Find/replace operates on the chapter body in the editor. Save as usual after edits.

### Importing text into chapters

With a writable project open in Writing:

1. In the volume/chapter rail, choose **Import**.
2. Pick one or more **.txt**, **.md**, **.docx**, or **.pdf** files (multi-select), or paste text into the Paste tab.
3. Choose the target volume. Optionally split Markdown by `#` / `##` headings into multiple chapters (applies per file).
4. Review the combined preview, then confirm. OPALUS creates the chapter(s) in selection order and opens the first one when possible.

PDF and Word imports keep **plain text only** (no layout, images, or styles).

### Exporting to PDF

In the volume/chapter rail:

- Project export writes volumes and chapters in order to a `.pdf` you choose.
- On a chapter row, export that chapter only.

Export uses a system Chinese-capable font when available. Markdown markers are lightly stripped; this is not a typeset print pipeline.

### Agent (writing-related)

The **Agent** panel is a multi-chat column: create or switch chats, then ask about any project by name. You can **Attach file**, or paste a long block (about **500+** characters)—OPALUS stages that paste automatically. Ask the Agent to import into a project/volume; it must show a confirmation proposal before chapters are created. The Agent cannot open arbitrary disk paths—only dialog-selected or auto-staged pasted content.

Word-count and progress dashboards are **not** finished product features yet.

---

## 4. Knowledge

### Built-in types

Built-in types are global and read-only (you cannot rename them or change their field list). Names are localized in the UI (for example Character / 角色).

| Name | Role |
|------|------|
| **Character** | People in the story |
| **Location** | Places |
| **Event** | Events |
| **Object** | Important items |
| **Organization** | Groups and factions |
| **World Rule** | Rules of the fictional world |

Each built-in type has seeded **entry fields** (aliases, occupation, landmarks, and so on) in addition to name and a long-form summary. You can fill those fields on entries.

### Custom types, entries, tags, and relationships

- **Custom knowledge types** are per project. You can define schema fields of type `text`, `textarea`, `number`, or `boolean`, then edit those values on entries of that type.
- **Entries** belong to one project and one type (built-in or custom). Built-in entries expose seeded structured fields; custom entries use the fields you defined on that type. Draft edits support **undo / redo** in the Knowledge workspace when available.
- **Tags** are per project and can be attached to knowledge entries.
- **Relationships** can connect knowledge entries to each other and connect **chapters** with **knowledge entries**, within the same project.
- **Destructive deletes** (types, tags, entries, relationships) open an **in-app confirmation** dialog; the delete runs only after you confirm.

### Relationship graph

Knowledge workspaces can show a **relationship graph** column (project nodes and edges, optional suggested links).

- Click a node to select it; empty canvas click clears the local selection.
- Hover or focus within the graph column to emphasize neighbors (dim other nodes). When the graph column is not active, nodes stay at full visibility.
- Double-click or use available actions to unpin a pinned node; open knowledge entries from the graph when offered.

---

## 5. Search (via Agent)

There is **no** separate Search dialog in the header. Project search runs through the **Agent** rail (keyword / substring matching on **saved** content).

### Fields

- **Chapters:** `title`, `content`
- **Knowledge entries:** `name`, long-form summary (`content`; list preview derived from it)

Matching is **keyword / substring** based, not semantic search.

### Results and filters

- Merged results are capped at about **100** hits (chapters are preferred in ordering).
- The Agent search path is **query-only**. **Type and tag filters are not available in the UI.**

### Opening the Agent for search or ask

- Use the **Agent** toolbar / header icon (pressed = open) to show or hide the Agent rail; the companion **navigation** icon works the same way for the left sidebar.
- **Ctrl+K** focuses the Agent input (when no other modal dialog layer is open). See [Keyboard Shortcuts](#8-keyboard-shortcuts).
- With a project in focus, the Agent placeholder invites you to search or ask about that project; unbound (“Global— mode lets you ask about projects by name.

---

## 6. Agent

### Settings overview

Open **Settings** for:

- **Appearance / Language** — theme and UI locale
- **Editor** — autosave, delay (1s / 2s / 5s / 10s), chapter body size and line spacing, find match-case default
- **Workspace** — default Writing/Knowledge panes; **Reset workspace layout** restores defaults and clears saved split widths
- **AI & Agent** — expand Agent rail by default; allow relationship writes; AI provider configs
- **Data** — shows the local data folder and database path; **Open data folder**; Backup / Restore
- **About** — version and data folder summary

### Configure a provider (required for model features)

1. Open **Settings → AI Provider** (under AI & Agent).
2. Create or edit an OpenAI-compatible provider (display name, base URL, model).
3. Set an API key. The key is stored in the **Windows Credential Manager** (service name: `com.opalus.app.ai-provider`). The app shows whether a key is saved; it does **not** show the secret again.
4. Enable the provider you want to use (at most one enabled provider in the current design).

### What the Agent does

- Keeps **multiple chat sessions** in local SQLite (create / switch / delete).
- Can **search** and **ask** about **already saved** chapter and knowledge content. **Unsaved editor drafts are not included**—save first if you need recent edits in context.
- Can list **sources** that were inserted into model context when the ask path returns them.
- Can **open** a writing project, chapter, or knowledge entry in the UI when those navigation tools succeed (you should land on the matching workspace view).
- Can **apply WRITE tools immediately**, then show a review strip to **undo** one or all changes from that run (undo survives restart for about 7 days). **DANGER** deletes still need strong confirmation first.
- After a confirmed mutation, Writing / Home / Knowledge refresh so new content appears without remounting the page.
- Restoring a database backup clears Agent chat sessions (see Limitations).

### Attach chapters as context (like pinning files in a chat)

You can hang up to **three saved chapters** on the current Agent chat so the next questions prioritize those chapters:

1. In Writing, open a chapter and choose **Send to Agent**, or
2. In the Agent footer, use **Add chapter** (needs an open writing project) or **Add current chapter** when a chapter is open in Writing.

Attached chapters appear as chips above the input. Click a chip title to open it in Writing; remove a chip anytime. Opening another chapter does **not** auto-replace your chips. Attaches are per chat session in memory (cleared after Restore or app restart).

### Privacy and network

- Materials included in prompts are sent to **the base URL you configured**. Remote providers leave your machine over the network.
- You can **Clear key** from the provider row in Settings. Deleting a provider configuration also tries to remove its credential. If clearing fails, use **Windows Credential Manager** afterward.

---

## 7. Backup and Restore

Open **Settings →Data**.

### Backup

1. Choose **Backup**.
2. Pick a destination file path that **does not already exist**.
3. If the file already exists, backup **fails without overwriting** it.

Backup creates a consistent copy of the live database. Prefer keeping backups outside the install folder, on a volume that supports normal file linking (some FAT/network locations may fail the backup publish step).

### Restore

1. Choose **Restore** and select a backup file.
2. Confirm the in-app warning: restore **replaces your current local database**.
3. Stay on Settings while restore runs. Navigation away is blocked during an in-flight restore.
4. On **success**, you remain on **Settings**, the workspace **project selection is cleared**, and Agent in-flight project-scoped work is invalidated. Pick a project again before continuing to write.

If restore validation fails, or the app reports that the database could not be recovered, follow the on-screen message. Do not assume the database was restored safely when the UI says otherwise.

### Uninstall and leftover data

When using the GitHub Release NSIS installer (or one you built yourself):

- **Default uninstall keeps application data** (including the database under `%APPDATA%\com.opalus.app\`).
- If you explicitly choose to **delete application data**, that **typically removes** the app’s Roaming and LocalAppData folders for `com.opalus.app` (database and usual logs). Treat that as destructive—not a guarantee re-verified on every machine.
- **API keys in Windows Credential Manager are not removed by uninstall.** Clear keys in Settings before uninstall when possible, or remove leftovers in Credential Manager afterward.

---

## 8. Keyboard Shortcuts

These shortcuts are **in-app** behaviors while OPALUS is focused. They are not global OS hotkeys.

| Shortcut | Behavior | When it applies |
|----------|----------|-----------------|
| **Ctrl+S** / **Meta+S** | Requests save on the active Writing or Knowledge save handler | Workspace save source is registered; ignored during IME composition; if a modal dialog layer is open, the browser “Save Page” action is blocked but content save is not run |
| **Ctrl+F** / **Meta+F** | Opens find in the chapter editor | Chapter editor focused |
| **Ctrl+H** / **Meta+H** | Opens find & replace in the chapter editor | Chapter editor focused |
| **Ctrl+K** | Focuses the Agent input | **Ctrl only** (Meta+K is not treated as this shortcut); ignored while a modal dialog layer is open |
| **Escape** | Dismisses the topmost app dialog (forms, confirmations, etc.) | Only the top dialog layer; busy dialogs may swallow Escape without closing |

---

## Related documents

- [`RELEASE_NOTES.md`](./RELEASE_NOTES.md) — what changed in each Early Access release
- [`LIMITATIONS.md`](./LIMITATIONS.md) — what is not supported yet
- [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) — common failures
- Repository `README.md` / `README.zh-CN.md` — overview and install summary
