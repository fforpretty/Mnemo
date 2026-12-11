import { AppError } from "../services/errors";
import type { RestoreReport } from "../types/commands";

export const RESTORE_CONFIRM_MESSAGE =
  "Restore will replace your current local database with the selected backup. " +
  "Mnemo creates a safety copy of the current database before switching. " +
  "Back up your current data first if you are unsure. Continue?";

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

export function formatDataOpError(error: unknown): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "RESTORE_VALIDATION_FAILED":
        return `RESTORE_VALIDATION_FAILED: Candidate database validation failed. ${error.message}`;
      case "RESTORE_ABORTED":
        return `RESTORE_ABORTED: Restore was aborted; the live database was not replaced. ${error.message}`;
      case "RESTORE_ROLLED_BACK":
        return `RESTORE_ROLLED_BACK: Restore switch failed; the original database was rolled back. ${error.message}`;
      case "DATABASE_UNAVAILABLE":
        return `DATABASE_UNAVAILABLE: The database is currently unavailable. ${error.message}`;
      default:
        return `${error.code}: ${error.message}`;
    }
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
