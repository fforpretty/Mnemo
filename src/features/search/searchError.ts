import { AppError } from "../../services/errors";
import { getLocale, t, type Locale } from "../../i18n";

/**
 * Maps search invoke / AppError codes to safe UI copy.
 * Dialog search only passes projectId + query; type/tag filters are unused in UI
 * but VALIDATION is still mapped by code (no English message parsing).
 */
export function formatSearchError(
  error: unknown,
  locale: Locale = getLocale(),
): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "NOT_FOUND":
        return t("errors.search.notFound", locale);
      case "VALIDATION":
        return t("errors.search.validation", locale);
      case "DATABASE_UNAVAILABLE":
        return t("errors.search.databaseUnavailable", locale);
      case "DATABASE":
        return t("errors.search.database", locale);
      case "IO":
        return t("errors.search.io", locale);
      default:
        return t("errors.search.generic", locale);
    }
  }

  return t("errors.search.generic", locale);
}
