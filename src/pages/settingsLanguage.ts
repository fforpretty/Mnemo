import { isLocale, LOCALES, type Locale } from "../i18n";

/** Native-script labels for the language picker (not catalog-translated). */
export const LANGUAGE_OPTIONS: ReadonlyArray<{
  value: Locale;
  label: string;
}> = [
  { value: "zh-Hans", label: "简体中文" },
  { value: "en-US", label: "English" },
];

export function languageSelectValues(): readonly Locale[] {
  return LOCALES;
}

export function parseLanguageSelectValue(value: string): Locale | null {
  return isLocale(value) ? value : null;
}

/** Mirrors Settings select change handling — no business data writes. */
export function applyLanguageSelection(
  current: Locale,
  nextRaw: string,
  setLocale: (locale: Locale) => void,
): boolean {
  const next = parseLanguageSelectValue(nextRaw);
  if (next === null || next === current) {
    return false;
  }
  setLocale(next);
  return true;
}
