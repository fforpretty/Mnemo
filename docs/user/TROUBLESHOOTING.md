# OPALUS â€?Troubleshooting

**Audience:** Early Access users and contributors.

Prefer fixing issues with backups, logs (after review), and the steps belowâ€?*do not** invent manual SQLite repairs or delete live database files.

Related reading: [`USER_GUIDE.md`](./USER_GUIDE.md), [`LIMITATIONS.md`](./LIMITATIONS.md), repository `README.md` / `README.zh-CN.md`.

---

## Privacy when asking for help

- Do **not** paste API keys, `Authorization` headers, full prompts, or private chapter/knowledge text into issues or chat.
- Do **not** upload your live database unless you intentionally choose to share it after reviewing its contents.
- Local logs are for **your** diagnosis. They are not guaranteed free of sensitive strings. If you share a log snippet, **read it first and redact** paths, names, or content you care about.

---

## 1. Installer, SmartScreen, and WebView2

### SmartScreen blocks the installer

**Symptom:** â€œWindows protected your PCâ€?/ unknown publisher.

**Cause:** Early Access builds are **not code-signed**.

**What to do:** Confirm the file came from this projectâ€™s **official GitHub Release**, then use **More info** â†?**Run anyway** only if you trust that source. Do not bypass SmartScreen for files from unknown sites.

### Installer fails or app will not start after install

1. Confirm you downloaded **`OPALUS_0.2.5_x64-setup.exe`** (Windows x64).
2. **WebView2:** The UI requires the WebView2 runtime. Installers use Tauriâ€™s **download bootstrapper** (`silent`). On a PC **without** WebView2, the first install may need **network access**. Install [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) manually if the bootstrapper cannot run offline.
3. Retry install as a normal interactive user (not a locked-down service account).
4. Check `%LOCALAPPDATA%\com.opalus.app\logs\` after a failed launch (Release builds do not rely on a console window).

### Build-from-source failures

- Use `npm install`, then `npm run tauri dev` / `npm run tauri build` from the repo root.
- Rust needs the Windows **MSVC** toolchain.
- Prefer the workspace `@tauri-apps/cli` via `npm run tauri â€¦`.
- First packaging runs may download NSIS tools; network timeouts need a retry.

---

## 2. Application startup

### Symptoms

- Process starts then exits, or a blank/failed window.
- Database-related failure during setup.

### What to check

1. **WebView2 Runtime** â€?without it, the UI cannot load.
2. **App data directory permissions** â€?OPALUS opens  
   `%APPDATA%\com.opalus.app\opalus.sqlite`  
   (identifier `com.opalus.app`). Fix ACL / profile issues; do not delete an unknown database that may contain work.
3. **Logs** â€?typically `%LOCALAPPDATA%\com.opalus.app\logs\` (base name `opalus`). Logger install is soft: if logging cannot start, the app may still attempt to run.
4. Prefer redacted log snippets; never send API keys or full manuscript text.

---

## 3. Database and project data

### Location

| Item | Typical Windows path |
|------|----------------------|
| Live database | `%APPDATA%\com.opalus.app\opalus.sqlite` |
| Related SQLite sidecars (when present) | same folder (`-wal` / `-shm` next to the main file) |
| Logs | `%LOCALAPPDATA%\com.opalus.app\logs\` |

### Database will not open / startup fails after open

Possible causes include permission problems, a failed integrity check on open, or migration / migration-history validation rejecting the file. Treat any open failure as **stop and protect data**, not as a cue to delete files.

### What to do

1. **Stop experimenting on the only copy.** Copy the entire `com.opalus.app` Roaming folder (or at least `opalus.sqlite` and any `-wal`/`-shm` beside it) to a safe backup location **before** further attempts.
2. Prefer restoring from a **Backup you previously created** in Settings (see below), rather than hand-editing SQLite.
3. **Do not** delete the live database, WAL, or SHM â€œto see if it helps.â€?
4. **Do not** run ad-hoc SQL repair scripts against the live file unless you are doing deliberate forensic work on a **copy**.

Migration and integrity failures are fail-closed by design. A validation error means â€œrefusing to proceed,â€?not a license to wipe the file.

---

## 4. Backup and Restore

All of these operations live under **Settings â†?Data**.

### Backup: destination already exists

- Backup **refuses to overwrite** an existing destination file.
- Choose a **new** path (the Save dialog suggests a timestamped name such as `opalus-backup-YYYYMMDD-HHmmss.sqlite`).

### Backup: cannot create the file

- Parent folder must exist and be writable.
- Disk full, permission denied, or volumes that cannot complete the backup publish step (including some FAT/exFAT/network locations) can fail with I/O or database-oriented messages. Your **live** workspace should remain unchanged when backup fails as designed.
- Prefer a local NTFS folder you control.
- If the UI says the database is **unavailable**, finish or recover from any restore issue first, or restart OPALUS after the DB is healthy again.

### Restore: validation failed

Messages along the lines of â€œnot a valid or compatible OPALUS backupâ€?mean the selected file was rejected **before** replacing the live database. Pick another backup or keep using the current DB.

### Restore outcomes (known codes)

| Situation (UI meaning) | Practical takeaway |
|------------------------|--------------------|
| **RESTORE_ABORTED** (or equivalent â€œdid not finishâ€?original not replacedâ€? | Live DB should still be the original; safe to continue after reading the message. |
| **RESTORE_ROLLED_BACK** | Switch may have started, but OPALUS rolled back to the original DB; workspace should be usable again. |
| **DATABASE_UNAVAILABLE** after restore | Automatic recovery failed. **Do not** close/retry blindly. Keep all backups. Do **not** assume data was restored safely. |
| Generic **IO** / **DATABASE** during restore | If the app still opens normally, the original may be intact; otherwise keep backups and seek careful recovery help. |

### During and after restore

- **Do not leave Settings** while restore is in progress.
- On **success**, you stay on Settings; **project selection is cleared**â€”select a project again before Writing/Knowledge/Agent work. Agent chat sessions are cleared by restore.
- Never treat a single backup file as disposable.

---

## 5. AI Provider, API keys, and Agent

There is **no** separate Ask AI or Search header dialog. Model Q&A, project search, and confirmed writes all go through the **Agent** rail.

### Provider not enabled / no key

- Settings â†?**AI Provider**: create a config, set **base URL** and **model**, **set an API key**, then **enable** the provider.
- Agent model features (ask / tool turns) need an enabled provider with a saved key. Failures are fail-closed; secrets are **not** read from SQLite.

### Windows Credential Manager issues

- **CREDENTIAL_UNAVAILABLE** â€?system credential store not usable; check Credential Manager access and retry.
- **CREDENTIAL_INVALID** â€?key rejected (empty, too long, or invalid for the store).
- **CREDENTIAL_FAILED** â€?store operation failed; retry or inspect Credential Manager.

You can **Clear key** from Settings when a key is saved. Uninstall does **not** reliably remove credentials (see Â§6). Service name used by OPALUS: `com.opalus.app.ai-provider`.

### Network, TLS, timeout, HTTP, protocol

Agent / provider error mapping covers cases such as:

- **AI_TIMEOUT** â€?request timed out.
- **AI_HTTP** â€?provider HTTP error.
- **AI_PROTOCOL** / response shape problems â€?incompatible or unexpected provider response.
- **AI_RESPONSE_TOO_LARGE** â€?response exceeded app limits.

Also check: wrong base URL, non-HTTPS remote URLs (app rules require HTTPS except allowed loopback HTTP), firewall, or a server that is not OpenAI-compatible enough for the adapter.

### Agent â€œignoresâ€?my latest edits

The Agent only uses **persisted** project content for search/ask grounding. **Unsaved editor drafts are not included.** Save (for example Ctrl+S) before asking.

### Agent proposals stuck / rejected

- WRITE applies immediately â€?use the review strip to undo; DANGER still needs the strong-confirmation checkbox.
- Chapter edit proposals expire or fail closed if the chapter changed since the proposal was created.
- Clearing the last Agent chat should leave **one** fresh session (not two). If you see duplicates after an older build, update to v0.2.5+.

### What not to share

Never send API keys, Authorization headers, or full private project bodies to supporters or public issues.

---

## 6. Uninstall and remaining data

When using the GitHub Release NSIS installer (or one you built yourself):

- **Default uninstall keeps application data**, including the database under `%APPDATA%\com.opalus.app\`.
- If the uninstaller offers **delete application data** and you select it, that typically removes the appâ€™s Roaming and LocalAppData folders for `com.opalus.app` (database and usual logs). Treat that choice as **destructive**.
- **API keys in Windows Credential Manager are not part of those folders.** Clear keys in Settings before uninstall when possible, or remove leftover entries in Credential Manager afterward.
- **Backup files you saved elsewhere** are ordinary files you chose; uninstall does not manage them.

---

## Quick â€œdo / donâ€™tâ€?

**Do**

- Keep Settings â†?Data backups in a folder you control (prefer local NTFS).
- Copy the AppData database folder before risky experiments.
- Redact logs before sharing.
- Verify installers come from the official GitHub Release.

**Donâ€™t**

- Delete `opalus.sqlite` / WAL / SHM to â€œresetâ€?a problem.
- Overwrite or discard your only backup.
- Paste secrets or manuscripts into public bug reports.
- Assume an unknown error means the database is corruptâ€”read the message and preserve copies first.
