import { describe, expect, it } from "vitest";
import {
  AGENT_RELATIONSHIPS_STORAGE_KEY,
  readStoredAgentAllowRelationshipWrites,
  resolveInitialAgentAllowRelationshipWrites,
  writeStoredAgentAllowRelationshipWrites,
} from "./agentRelationshipsStore";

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

describe("agentRelationshipsStore", () => {
  it("defaults to disabled", () => {
    expect(resolveInitialAgentAllowRelationshipWrites(memoryStorage())).toBe(
      false,
    );
  });

  it("persists on/off", () => {
    const storage = memoryStorage();
    writeStoredAgentAllowRelationshipWrites(true, storage);
    expect(storage.getItem(AGENT_RELATIONSHIPS_STORAGE_KEY)).toBe("1");
    expect(readStoredAgentAllowRelationshipWrites(storage)).toBe(true);
    writeStoredAgentAllowRelationshipWrites(false, storage);
    expect(readStoredAgentAllowRelationshipWrites(storage)).toBe(false);
  });
});
