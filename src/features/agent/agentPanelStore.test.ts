import { describe, expect, it } from "vitest";
import {
  AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX,
  AGENT_PANEL_STORAGE_KEY,
  defaultAgentPanelExpandedForViewport,
  readStoredAgentPanelExpanded,
  resolveInitialAgentPanelExpanded,
  writeStoredAgentPanelExpanded,
} from "./agentPanelStore";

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

describe("agentPanelStore", () => {
  it("defaults collapsed at 960px and expanded at layout-derived minimum", () => {
    expect(defaultAgentPanelExpandedForViewport(960)).toBe(false);
    expect(
      defaultAgentPanelExpandedForViewport(
        AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX - 1,
      ),
    ).toBe(false);
    expect(
      defaultAgentPanelExpandedForViewport(
        AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX,
      ),
    ).toBe(true);
  });

  it("persists and reads preference", () => {
    const storage = memoryStorage();
    writeStoredAgentPanelExpanded(true, storage);
    expect(storage.getItem(AGENT_PANEL_STORAGE_KEY)).toBe("1");
    expect(readStoredAgentPanelExpanded(storage)).toBe(true);
    writeStoredAgentPanelExpanded(false, storage);
    expect(readStoredAgentPanelExpanded(storage)).toBe(false);
  });

  it("stored preference overrides viewport default", () => {
    const storage = memoryStorage({ [AGENT_PANEL_STORAGE_KEY]: "1" });
    expect(resolveInitialAgentPanelExpanded(storage, 960)).toBe(true);
    const collapsed = memoryStorage({ [AGENT_PANEL_STORAGE_KEY]: "0" });
    expect(
      resolveInitialAgentPanelExpanded(
        collapsed,
        AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX + 100,
      ),
    ).toBe(false);
  });

  it("uses viewport default when nothing stored", () => {
    expect(resolveInitialAgentPanelExpanded(memoryStorage(), 960)).toBe(false);
    expect(
      resolveInitialAgentPanelExpanded(
        memoryStorage(),
        AGENT_PANEL_DEFAULT_EXPAND_MIN_WIDTH_PX,
      ),
    ).toBe(true);
  });
});
