# OPALUS — Troubleshooting

**Audience:** Developers and early adopters who build and deploy OPALUS themselves.

OPALUS is **not a formally released product**. There is no official public installer download. Prefer fixing issues with backups, logs (after review), and the steps below—**do not** invent manual SQLite repairs or delete live database files.

Related reading: [`USER_GUIDE.md`](./USER_GUIDE.md), [`LIMITATIONS.md`](./LIMITATIONS.md), repository `README.md` (build commands).

---

## Privacy when asking for help

- Do **not** paste API keys, `Authorization` headers, full prompts, or private chapter/knowledge text into issues or chat.
- Do **not** upload your live database unless you intentionally choose to share it after reviewing its contents.
- Local logs are for **your** diagnosis. They are not guaranteed free of sensitive strings. If you share a log snippet, **read it first and redact** paths, names, or content you care about.

---

## 1. Build and development environment

### Symptoms

- `npm install` / `npm run tauri dev` / `npm run tauri build` fail before the app window appears.
- Rust or Tauri CLI errors during compile or bundle.

### What to check

1. **Node.js / npm**  
   From the repo root, use the project’s documented flow: `npm install`, then `npm run tauri dev` or `npm run tauri build` (see `README.md` and `package.json` scripts). If `npm` itself is missing or very old, install a current Node.js LTS for Windows and retry.

2. **Rust / Cargo (MSVC on Windows)**  
   Release and Tauri builds need a working Rust toolchain. If `cargo` is missing or cannot find the MSVC linker, install/update [Rust](https://rustup.rs/) with the Windows MSVC target and the Visual Studio C++ build tools, then retry from a new terminal.

3. **Tauri CLI**  
   The app uses the workspace `@tauri-apps/cli` via `npm run tauri …`. Prefer that over a mismatched global CLI. Version skew warnings from Tauri about packages should be resolved by aligning dependencies in this repo rather than mixing tools.

4. **Windows build extras for packaging**  
   A normal `tauri build` may download NSIS-related tools the first time. Network timeouts while fetching those tools have been seen in constrained environments; retry with a stable network, or ensure NSIS tooling is available as documented by Tauri for your CLI version. Packaging success in one environment does **not** mean a public release exists.

5. **WebView2**  
   The desktop UI needs the WebView2 runtime. Installers you build yourself are configured to use Tauri’s **download bootstrapper** mode: on a machine **without** WebView2, the first install may need **network access** to obtain the bootstrapper. Development (`tauri dev`) also needs WebView2 present on the machine.

6. **Dev vs Release**  
   - `npm run tauri dev`: development webview, typically more console-oriented feedback.  
   - `npm run tauri build`: production frontend build + Rust release + optional NSIS bundle.  
   Failures only in Release often point to frontend `tsc`/`vite` production build, Rust `release` compile, or bundler/NSIS steps—not to “database corruption.”

Avoid guessing undocumented exit codes. Read the **last error lines** from the failing command output.

---

## 2. Application startup

### Symptoms

- Process starts then exits, or a blank/failed window.
- Database-related failure during setup.

### What to check

1. **WebView2 Runtime**  
   Confirm WebView2 is installed (or allow the installer bootstrapper to run with network). Without it, the UI cannot load.

2. **App data directory permissions**  
   On startup OPALUS uses the app data directory and opens  
   `%APPDATA%\com.opalus.app\opalus.sqlite`  
   (see `lib.rs` + `tauri.conf.json` identifier `com.opalus.app`).  
   If that folder is not writable (enterprise lockdown, broken profile, ACL issues), startup can fail. Fix permissions or run under a normal user profile; do not “fix” by deleting an unknown database that may contain work.

3. **Logs**  
   File logging targets the OS app log directory (`LogDir`), with a base name of `opalus`. On Windows this is typically under:  
   `%LOCALAPPDATA%\com.opalus.app\logs\`  
   Debug builds may also mirror to stdout; **Release builds do not rely on a console window** for day-to-day use—check the log directory instead.  
   Logger install is soft: if logging cannot start, the app may still attempt to run without a global file logger.

4. **Collecting diagnostics**  
   Prefer: build/run command output (for build failures), and a **redacted** recent log snippet (for runtime). Do not send API keys or full manuscript text.

---

## 3. Database and project data

### Location

| Item | Typical Windows path |
|------|----------------------|
| Live database | `%APPDATA%\com.opalus.app\opalus.sqlite` |
| Related SQLite sidecars (when present) | same folder (`-wal` / `-shm` next to the main file) |
| Logs | `%LOCALAPPDATA%\com.opalus.app\logs\` |

### Database will not open / startup fails after open

Possible causes include permission problems, a failed integrity check on open, or migration / migration-history validation rejecting the file. Exact UI or log wording varies; treat any open failure as **stop and protect data**, not as a cue to delete files.

### What to do

1. **Stop experimenting on the only copy.** Copy the entire `com.opalus.app` Roaming folder (or at least `opalus.sqlite` and any `-wal`/`-shm` beside it) to a safe backup location **before** further attempts.
2. Prefer restoring from a **Backup you previously created** in Settings (see below), rather than hand-editing SQLite.
3. **Do not** delete the live database, WAL, or SHM “to see if it helps.” That can destroy recoverable state.
4. **Do not** run ad-hoc SQL repair scripts against the live file unless you are doing deliberate forensic work on a **copy**.

Migration and integrity failures are fail-closed by design in recent hardening work. A validation error means “refusing to proceed,” not a license to wipe the file.

---

## 4. Backup and Restore

All of these operations live under **Settings → Data**. User-visible messages for known codes are fixed copy in the UI (see `settingsDataOps.ts`).

### Backup: destination already exists

- Backup **refuses to overwrite** an existing destination file.
- Choose a **new** path (the Save dialog suggests a timestamped name such as `opalus-backup-YYYYMMDD-HHmmss.sqlite`).

### Backup: cannot create the file

- Parent folder must exist and be writable.
- Disk full, permission denied, or volumes that cannot complete the backup publish step can fail with I/O or database-oriented messages. Your **live** workspace should remain unchanged when backup fails as designed.
- If the UI says the database is **unavailable**, finish or recover from any restore issue first, or restart OPALUS after the DB is healthy again.

### Restore: validation failed

Messages along the lines of “not a valid or compatible OPALUS backup” mean the selected file was rejected **before** replacing the live database (integrity / migration history / compatibility checks). Pick another backup or keep using the current DB.

### Restore outcomes (known codes)

| Situation (UI meaning) | Practical takeaway |
|------------------------|--------------------|
| **RESTORE_ABORTED** (or equivalent “did not finish… original not replaced”) | Live DB should still be the original; safe to continue after reading the message. |
| **RESTORE_ROLLED_BACK** | Switch may have started, but OPALUS rolled back to the original DB; workspace should be usable again. |
| **DATABASE_UNAVAILABLE** after restore | Automatic recovery failed. **Do not** close/retry blindly. Keep all backups. Do **not** assume data was restored safely. |
| Generic **IO** / **DATABASE** during restore | If the app still opens normally, the original may be intact; otherwise keep backups and seek careful recovery help. |

### During and after restore

- **Do not leave Settings** while restore is in progress (navigation is blocked while restore is busy).
- On **success**, you stay on Settings; **project selection is cleared**—select a project again before Writing/Knowledge/Search/Ask AI.
- Never treat a single backup file as disposable: keep copies, and do not overwrite your only backup with a new backup to the same path (backup will refuse an existing path anyway—use a new filename).

---

## 5. AI Provider and credentials

### Provider not enabled / no key

- Settings → **AI Provider**: create a config, set **base URL** and **model**, **set an API key**, then **enable** the provider you intend to use.
- Ask AI needs an enabled provider. “No API key” / missing credential cases fail closed rather than reading secrets from SQLite.

### Windows Credential Manager issues

UI mapping includes:

- **CREDENTIAL_UNAVAILABLE** — system credential store not usable; check Credential Manager access and retry.
- **CREDENTIAL_INVALID** — key rejected (empty, too long, or invalid for the store).
- **CREDENTIAL_FAILED** — store operation failed; retry or inspect Credential Manager.

You can **Clear key** from Settings when a key is saved. Uninstall does **not** reliably remove credentials (see §6).

### Network, TLS, timeout, HTTP, protocol

Ask AI error mapping (`askAiError.ts`) covers cases such as:

- **AI_TIMEOUT** — request timed out.
- **AI_HTTP** — provider HTTP error.
- **AI_PROTOCOL** / response shape problems — incompatible or unexpected provider response.
- **AI_RESPONSE_TOO_LARGE** — response exceeded app limits.

Also check: wrong base URL, non-HTTPS remote URLs (app rules require HTTPS except allowed loopback HTTP), firewall, or a server that is not OpenAI-compatible enough for the adapter.

### Ask AI “ignores” my latest edits

Ask AI only uses **persisted** project content. **Unsaved editor drafts are not included.** Save (for example Ctrl+S) before asking if you need those edits in context.

### What not to share

Never send API keys, Authorization headers, or full private project bodies to supporters or public issues.

---

## 6. Uninstall and remaining data

When using an NSIS installer **you built yourself** (not a public official release):

- **Default uninstall keeps application data**, including the database under `%APPDATA%\com.opalus.app\`.
- If the uninstaller offers **delete application data** and you select it, that typically removes the app’s Roaming and LocalAppData folders for `com.opalus.app` (database and usual logs). Treat that choice as **destructive**. This behavior follows the Tauri NSIS template; phrase it as “usually / according to the installer,” not as a guarantee measured on every machine in this doc.
- **API keys in Windows Credential Manager are not part of those folders.** Clear keys in Settings before uninstall when possible, or remove leftover entries in Credential Manager afterward.
- **Backup files you saved elsewhere** are ordinary files you chose; uninstall does not manage them. Keep them safe deliberately.

---

## Quick “do / don’t”

**Do**

- Keep Settings → Data backups in a folder you control.
- Copy the AppData database folder before risky experiments.
- Redact logs before sharing.

**Don’t**

- Delete `opalus.sqlite` / WAL / SHM to “reset” a problem.
- Overwrite or discard your only backup.
- Paste secrets or manuscripts into public bug reports.
- Assume an unknown error means the database is corrupt—read the message and preserve copies first.
