import { isLocale, type Locale } from "./types";

export const LOCALE_STORAGE_KEY = "opalus.locale";

let currentLocale: Locale = "en-US";

const listeners = new Set<(locale: Locale) => void>();

export function getLocale(): Locale {
  return currentLocale;
}

/** Updates in-memory locale and notifies listeners (Context). Does not write storage. */
export function setLocaleState(locale: Locale): void {
  if (currentLocale === locale) {
    return;
  }
  currentLocale = locale;
  for (const listener of listeners) {
    listener(locale);
  }
}

export function subscribeLocale(listener: (locale: Locale) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function detectSystemLocale(
  languageTags: readonly string[] = typeof navigator !== "undefined"
    ? (navigator.languages?.length ? navigator.languages : [navigator.language])
    : [],
): Locale {
  try {
    for (const tag of languageTags) {
      if (!tag) {
        continue;
      }
      const lower = tag.toLowerCase();
      if (lower === "zh" || lower.startsWith("zh-")) {
        return "zh-Hans";
      }
    }
  } catch {
    // fall through
  }
  return "en-US";
}

export function readStoredLocale(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): Locale | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(LOCALE_STORAGE_KEY);
    if (raw && isLocale(raw)) {
      return raw;
    }
  } catch {
    // ignore quota / privacy mode
  }
  return null;
}

export function writeStoredLocale(
  locale: Locale,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

/**
 * Saved preference wins; else system language (zh* → zh-Hans, else en-US).
 * AppSettings SQLite is not implemented — use localStorage (same class of
 * app-shell preference as panel widths), not project/DB records.
 */
export function resolveInitialLocale(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
  languageTags?: readonly string[],
): Locale {
  return readStoredLocale(storage) ?? detectSystemLocale(languageTags);
}

/** Apply locale in memory and persist for next launch. */
export function setAndPersistLocale(locale: Locale): void {
  writeStoredLocale(locale);
  setLocaleState(locale);
}
