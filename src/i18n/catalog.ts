import { enUS, type MessageKey } from "./locales/en-US";
import { zhHans } from "./locales/zh-Hans";
import type { Locale } from "./types";

export type { MessageKey };

const catalogs: Record<Locale, Record<MessageKey, string>> = {
  "en-US": enUS,
  "zh-Hans": zhHans,
};

export function getCatalog(locale: Locale): Record<MessageKey, string> {
  return catalogs[locale];
}

/** Throws if zh-Hans is missing any en-US key (dev / test guard). */
export function assertLocaleKeyParity(): void {
  const enKeys = Object.keys(enUS) as MessageKey[];
  const zhKeys = new Set(Object.keys(zhHans));
  const missing = enKeys.filter((key) => !zhKeys.has(key));
  if (missing.length > 0) {
    throw new Error(`zh-Hans missing keys: ${missing.join(", ")}`);
  }
  const enSet = new Set(enKeys);
  const extra = Object.keys(zhHans).filter((key) => !enSet.has(key as MessageKey));
  if (extra.length > 0) {
    throw new Error(`zh-Hans has unknown keys: ${extra.join(", ")}`);
  }
}
