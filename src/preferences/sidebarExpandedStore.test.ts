import { describe, expect, it } from "vitest";
import {
  readStoredSidebarExpanded,
  resolveInitialSidebarExpanded,
  SIDEBAR_EXPANDED_STORAGE_KEY,
  writeStoredSidebarExpanded,
} from "./sidebarExpandedStore";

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

describe("sidebarExpandedStore", () => {
  it("defaults to expanded", () => {
    expect(resolveInitialSidebarExpanded(memoryStorage())).toBe(true);
  });

  it("persists collapse preference", () => {
    const storage = memoryStorage();
    writeStoredSidebarExpanded(false, storage);
    expect(storage.getItem(SIDEBAR_EXPANDED_STORAGE_KEY)).toBe("0");
    expect(readStoredSidebarExpanded(storage)).toBe(false);
  });
});
