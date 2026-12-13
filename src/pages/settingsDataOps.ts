import { AppError } from "../services/errors";
import type { RestoreReport } from "../types/commands";
import { getLocale, t, type Locale } from "../i18n";

export function restoreConfirmMessage(locale: Locale = getLocale()): string {
  return t("settings.data.restoreConfirm", locale);
}

/** Which Settings data operation produced the error (drives fixed copy). */
export type DataOpKind = "backup" | "restore";

const BACKUP_ERROR_KEYS = {
  VALIDATION: "errors.backup.validation",
  IO: "errors.backup.io",
  DATABASE: "errors.backup.database",
  DATABASE_UNAVAILABLE: "errors.backup.databaseUnavailable",
} as const;

const RESTORE_ERROR_KEYS = {
  RESTORE_VALIDATION_FAILED: "errors.restore.validation",
  VALIDATION: "errors.restore.validation",
  RESTORE_ABORTED: "errors.restore.aborted",
  RESTORE_ROLLED_BACK: "errors.restore.rolledBack",
  DATABASE_UNAVAILABLE: "errors.restore.databaseUnavailable",
  IO: "errors.restore.io",
  DATABASE: "errors.restore.database",
} as const;

/** Default Save Dialog filename: opalus-backup-YYYYMMDD-HHmmss.sqlite */
export function defaultBackupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `opalus-backup-${yyyy}${mm}${dd}-${hh}${mi}${ss}.sqlite`;
}

/**
 * User-facing Backup / Restore errors for Settings.
 *
 * Known data-op codes use fixed localized copy only — never appends
 * `CommandError.message` (paths, temp names, SQLite/IO details).
 * Unknown codes and non-AppError use the safe generic fallback.
 */
export function formatDataOpError(
  error: unknown,
  op: DataOpKind,
  locale: Locale = getLocale(),
): string {
  if (error instanceof AppError) {
    const catalog = op === "backup" ? BACKUP_ERROR_KEYS : RESTORE_ERROR_KEYS;
    const key = catalog[error.code as keyof typeof catalog];
    if (key !== undefined) {
      return t(key, locale);
    }
    return t("errors.generic", locale);
  }
  return t("errors.generic", locale);
}

export function formatRestoreSuccess(
  report: RestoreReport,
  locale: Locale = getLocale(),
): string {
  return t("settings.data.restoreSuccess", locale, {
    applied: report.applied_prefix_len,
    known: report.known_migration_count,
  });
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
