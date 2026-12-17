import { describe, expect, it } from "vitest";
import {
  EDITOR_FONT_SCALE_STORAGE_KEY,
  EDITOR_LINE_HEIGHT_STORAGE_KEY,
  isEditorFontScale,
  isEditorLineHeight,
  readStoredEditorFontScale,
  readStoredEditorLineHeight,
  resolveInitialEditorFontScale,
  resolveInitialEditorLineHeight,
  writeStoredEditorFontScale,
  writeStoredEditorLineHeight,
} from "./editorTypographyStore";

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

describe("editorTypographyStore", () => {
  it("defaults to md / comfortable", () => {
    const storage = memoryStorage();
    expect(resolveInitialEditorFontScale(storage)).toBe("md");
    expect(resolveInitialEditorLineHeight(storage)).toBe("comfortable");
  });

  it("validates values", () => {
    expect(isEditorFontScale("lg")).toBe(true);
    expect(isEditorFontScale("xl")).toBe(false);
    expect(isEditorLineHeight("compact")).toBe(true);
    expect(isEditorLineHeight("loose")).toBe(false);
  });

  it("persists typography", () => {
    const storage = memoryStorage();
    writeStoredEditorFontScale("sm", storage);
    writeStoredEditorLineHeight("compact", storage);
    expect(storage.getItem(EDITOR_FONT_SCALE_STORAGE_KEY)).toBe("sm");
    expect(storage.getItem(EDITOR_LINE_HEIGHT_STORAGE_KEY)).toBe("compact");
    expect(readStoredEditorFontScale(storage)).toBe("sm");
    expect(readStoredEditorLineHeight(storage)).toBe("compact");
  });
});
