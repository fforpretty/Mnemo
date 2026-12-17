import { describe, expect, it } from "vitest";
import {
  AUTOSAVE_DELAY_STORAGE_KEY,
  DEFAULT_AUTOSAVE_DELAY_MS,
  isAutosaveDelayMs,
  readStoredAutosaveDelayMs,
  resolveInitialAutosaveDelayMs,
  writeStoredAutosaveDelayMs,
} from "./autosaveDelayStore";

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

describe("autosaveDelayStore", () => {
  it("defaults to 2000ms", () => {
    expect(resolveInitialAutosaveDelayMs(memoryStorage())).toBe(
      DEFAULT_AUTOSAVE_DELAY_MS,
    );
  });

  it("validates presets", () => {
    expect(isAutosaveDelayMs(2000)).toBe(true);
    expect(isAutosaveDelayMs(3000)).toBe(false);
  });

  it("persists delay", () => {
    const storage = memoryStorage();
    writeStoredAutosaveDelayMs(5000, storage);
    expect(storage.getItem(AUTOSAVE_DELAY_STORAGE_KEY)).toBe("5000");
    expect(readStoredAutosaveDelayMs(storage)).toBe(5000);
  });
});
