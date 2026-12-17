import { describe, expect, it } from "vitest";
import {
  FIND_CASE_SENSITIVE_STORAGE_KEY,
  readStoredFindCaseSensitive,
  resolveInitialFindCaseSensitive,
  writeStoredFindCaseSensitive,
} from "./findCaseSensitiveStore";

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

describe("findCaseSensitiveStore", () => {
  it("defaults to false", () => {
    expect(resolveInitialFindCaseSensitive(memoryStorage())).toBe(false);
  });

  it("persists on/off", () => {
    const storage = memoryStorage();
    writeStoredFindCaseSensitive(true, storage);
    expect(storage.getItem(FIND_CASE_SENSITIVE_STORAGE_KEY)).toBe("1");
    expect(readStoredFindCaseSensitive(storage)).toBe(true);
    writeStoredFindCaseSensitive(false, storage);
    expect(readStoredFindCaseSensitive(storage)).toBe(false);
  });
});
