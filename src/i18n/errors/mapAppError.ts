import { t } from "../t";
import type { MessageKey } from "../catalog";
import type { Locale } from "../types";
import { getLocale } from "../localeStore";

/** Safe user-facing fallback for unknown codes / non-AppError. */
export function genericErrorMessage(locale: Locale = getLocale()): string {
  return t("errors.generic", locale);
}

export function messageForKey(
  key: MessageKey,
  locale: Locale = getLocale(),
  params?: Record<string, string | number>,
): string {
  return t(key, locale, params);
}
