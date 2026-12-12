import { getCatalog, type MessageKey } from "./catalog";
import { interpolate } from "./interpolate";
import type { Locale } from "./types";

export type TParams = Record<string, string | number>;

/**
 * Pure lookup for a locale. Missing keys warn and return the key string
 * (should not happen when catalogs stay in parity).
 */
export function t(
  key: MessageKey,
  locale: Locale,
  params?: TParams,
): string {
  const catalog = getCatalog(locale);
  const template = catalog[key];
  if (template === undefined) {
    if (import.meta.env.DEV) {
      console.warn(`[i18n] missing key "${key}" for locale ${locale}`);
    }
    return key;
  }
  return interpolate(template, params);
}
