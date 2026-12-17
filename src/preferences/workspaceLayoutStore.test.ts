import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSPACE_PANE_DEFAULTS,
  KNOWLEDGE_SPLIT_WIDTHS_KEY,
  WRITING_OUTLINE_OPEN_KEY,
  WRITING_SPLIT_WIDTHS_KEY,
  readWorkspaceFlag,
  readWorkspacePaneDefaults,
  resetWorkspaceLayout,
  writeWorkspaceFlag,
  writeWorkspacePaneDefaults,
} from "./workspaceLayoutStore";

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

describe("workspaceLayoutStore", () => {
  it("reads defaults when empty", () => {
    expect(readWorkspacePaneDefaults(memoryStorage())).toEqual(
      DEFAULT_WORKSPACE_PANE_DEFAULTS,
    );
  });

  it("writes and reads pane flags", () => {
    const storage = memoryStorage();
    writeWorkspaceFlag(WRITING_OUTLINE_OPEN_KEY, false, storage);
    expect(readWorkspaceFlag(WRITING_OUTLINE_OPEN_KEY, true, storage)).toBe(
      false,
    );
  });

  it("reset clears split widths and restores defaults", () => {
    const storage = memoryStorage({
      [WRITING_OUTLINE_OPEN_KEY]: "0",
      [WRITING_SPLIT_WIDTHS_KEY]: "{\"left\":100}",
      [KNOWLEDGE_SPLIT_WIDTHS_KEY]: "{\"left\":100}",
    });
    writeWorkspacePaneDefaults(
      { ...DEFAULT_WORKSPACE_PANE_DEFAULTS, writingOutlineOpen: false },
      storage,
      { notify: false },
    );
    const next = resetWorkspaceLayout(storage);
    expect(next).toEqual(DEFAULT_WORKSPACE_PANE_DEFAULTS);
    expect(storage.getItem(WRITING_OUTLINE_OPEN_KEY)).toBe("1");
    expect(storage.getItem(WRITING_SPLIT_WIDTHS_KEY)).toBeNull();
    expect(storage.getItem(KNOWLEDGE_SPLIT_WIDTHS_KEY)).toBeNull();
  });
});
