import { describe, expect, it } from "vitest";
import {
  AUTOSAVE_STORAGE_KEY,
  readStoredAutosaveEnabled,
  resolveInitialAutosaveEnabled,
  writeStoredAutosaveEnabled,
} from "./autosaveStore";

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

describe("autosaveStore", () => {
  it("defaults to enabled", () => {
    expect(resolveInitialAutosaveEnabled(memoryStorage())).toBe(true);
  });

  it("persists off/on", () => {
    const storage = memoryStorage();
    writeStoredAutosaveEnabled(false, storage);
    expect(storage.getItem(AUTOSAVE_STORAGE_KEY)).toBe("0");
    expect(readStoredAutosaveEnabled(storage)).toBe(false);
    writeStoredAutosaveEnabled(true, storage);
    expect(readStoredAutosaveEnabled(storage)).toBe(true);
  });
});
