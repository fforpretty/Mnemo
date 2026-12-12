import { describe, expect, it } from "vitest";
import {
  applyResolvedTheme,
  isThemePreference,
  readStoredThemePreference,
  resolveInitialThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
  writeStoredThemePreference,
} from "./themeStore";

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("themeStore", () => {
  it("validates preferences", () => {
    expect(isThemePreference("light")).toBe(true);
    expect(isThemePreference("dark")).toBe(true);
    expect(isThemePreference("system")).toBe(true);
    expect(isThemePreference("sepia")).toBe(false);
  });

  it("resolves system from media", () => {
    expect(resolveTheme("system", { matches: true })).toBe("dark");
    expect(resolveTheme("system", { matches: false })).toBe("light");
    expect(resolveTheme("dark", { matches: false })).toBe("dark");
  });

  it("persists and reads preference", () => {
    const storage = memoryStorage();
    writeStoredThemePreference("dark", storage);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(readStoredThemePreference(storage)).toBe("dark");
    expect(resolveInitialThemePreference(storage)).toBe("dark");
    expect(resolveInitialThemePreference(memoryStorage())).toBe("system");
  });

  it("applies dataset theme", () => {
    const el = { dataset: {} as DOMStringMap };
    applyResolvedTheme("dark", el as HTMLElement);
    expect(el.dataset.theme).toBe("dark");
  });
});
