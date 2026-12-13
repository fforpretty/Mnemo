export const THEME_STORAGE_KEY = "opalus.theme";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const THEME_PREFERENCES: readonly ThemePreference[] = [
  "light",
  "dark",
  "system",
];

let currentPreference: ThemePreference = "light";
const listeners = new Set<(preference: ThemePreference) => void>();

export function isThemePreference(value: string): value is ThemePreference {
  return (THEME_PREFERENCES as readonly string[]).includes(value);
}

export function getThemePreference(): ThemePreference {
  return currentPreference;
}

export function setThemePreferenceState(preference: ThemePreference): void {
  if (currentPreference === preference) {
    return;
  }
  currentPreference = preference;
  for (const listener of listeners) {
    listener(preference);
  }
}

export function subscribeThemePreference(
  listener: (preference: ThemePreference) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function detectSystemTheme(
  media: { matches: boolean } | null = typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null,
): ResolvedTheme {
  return media?.matches ? "dark" : "light";
}

export function resolveTheme(
  preference: ThemePreference,
  media?: { matches: boolean } | null,
): ResolvedTheme {
  if (preference === "system") {
    return detectSystemTheme(media);
  }
  return preference;
}

export function applyResolvedTheme(
  theme: ResolvedTheme,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null,
): void {
  if (!root) {
    return;
  }
  root.dataset.theme = theme;
}

export function readStoredThemePreference(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): ThemePreference | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    if (raw && isThemePreference(raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredThemePreference(
  preference: ThemePreference,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // ignore
  }
}

export function resolveInitialThemePreference(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): ThemePreference {
  return readStoredThemePreference(storage) ?? "system";
}

/** Persist preference, update listeners, and apply effective theme to the DOM. */
export function setAndPersistThemePreference(
  preference: ThemePreference,
): void {
  writeStoredThemePreference(preference);
  setThemePreferenceState(preference);
  applyResolvedTheme(resolveTheme(preference));
}

/** Boot-time apply (before React). */
export function bootstrapTheme(): ThemePreference {
  const preference = resolveInitialThemePreference();
  setThemePreferenceState(preference);
  applyResolvedTheme(resolveTheme(preference));
  return preference;
}
