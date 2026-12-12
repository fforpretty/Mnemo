import { AppError } from "../services/errors";
import type { RestoreReport } from "../types/commands";

export const RESTORE_CONFIRM_MESSAGE =
  "Restore will replace your current local database with the selected backup. " +
  "Mnemo creates a safety copy of the current database before switching. " +
  "Back up your current data first if you are unsure. Continue?";

/** Which Settings data operation produced the error (drives fixed copy). */
export type DataOpKind = "backup" | "restore";

const BACKUP_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION:
    "Backup could not start. Check that the destination is a new file in an existing folder, and that it does not already exist.",
  IO: "Backup failed because the destination could not be written. Check disk space and folder permissions, then try again.",
  DATABASE:
    "Backup failed while copying the database. Your current workspace was not changed. Try again, or choose a different destination.",
  DATABASE_UNAVAILABLE:
    "Backup is unavailable because the local database is not ready. Restart Mnemo and try again.",
};

const RESTORE_ERROR_MESSAGES: Record<string, string> = {
  RESTORE_VALIDATION_FAILED:
    "Restore could not start. The selected file is not a valid or compatible Mnemo backup.",
  VALIDATION:
    "Restore could not start. The selected file is not a valid or compatible Mnemo backup.",
  RESTORE_ABORTED:
    "Restore did not finish. Your original database was not replaced and should still be usable.",
  RESTORE_ROLLED_BACK:
    "Restore failed after the switch began, but Mnemo rolled back to your original database. Your workspace should be usable again.",
  DATABASE_UNAVAILABLE:
    "Restore failed and the database could not be recovered automatically. Do not close or repeatedly retry Mnemo. Keep your backup files and contact support for recovery help. Do not assume your data was restored safely.",
  IO: "Restore failed due to a file system error. If your workspace still opens normally, your original database was likely not replaced. Otherwise keep your backups and contact support.",
  DATABASE:
    "Restore failed due to a database error. If your workspace still opens normally, your original database was likely not replaced. Otherwise keep your backups and contact support.",
};

/** Default Save Dialog filename: mnemo-backup-YYYYMMDD-HHmmss.sqlite */
export function defaultBackupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `mnemo-backup-${yyyy}${mm}${dd}-${hh}${mi}${ss}.sqlite`;
}

/**
 * User-facing Backup / Restore errors for Settings.
 *
 * Known data-op codes use fixed copy only — never appends `CommandError.message`
 * (paths, temp names, SQLite/IO details). Unrelated codes keep `code: message`.
 */
export function formatDataOpError(error: unknown, op: DataOpKind): string {
  if (error instanceof AppError) {
    const catalog = op === "backup" ? BACKUP_ERROR_MESSAGES : RESTORE_ERROR_MESSAGES;
    const fixed = catalog[error.code];
    if (fixed !== undefined) {
      return fixed;
    }
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}

export function formatRestoreSuccess(report: RestoreReport): string {
  return (
    `Restore succeeded. Applied migrations: ${report.applied_prefix_len}; ` +
    `known migrations: ${report.known_migration_count}.`
  );
}

/** Whether App should reject leaving Settings during an in-flight restore. */
export function shouldBlockNavigateDuringRestore(
  restoreBusy: boolean,
  targetPage: string,
  activePage: string,
): boolean {
  if (!restoreBusy) {
    return false;
  }
  return targetPage !== activePage;
}
