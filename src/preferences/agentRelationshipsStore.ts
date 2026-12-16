export const AGENT_RELATIONSHIPS_STORAGE_KEY =
  "opalus.agent.allowRelationshipWrites";

let allowRelationshipWrites = false;
const listeners = new Set<(enabled: boolean) => void>();

export function getAgentAllowRelationshipWrites(): boolean {
  return allowRelationshipWrites;
}

export function setAgentAllowRelationshipWritesState(enabled: boolean): void {
  if (allowRelationshipWrites === enabled) {
    return;
  }
  allowRelationshipWrites = enabled;
  for (const listener of listeners) {
    listener(enabled);
  }
}

export function subscribeAgentAllowRelationshipWrites(
  listener: (enabled: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readStoredAgentAllowRelationshipWrites(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(AGENT_RELATIONSHIPS_STORAGE_KEY);
    if (raw === "0" || raw === "false") {
      return false;
    }
    if (raw === "1" || raw === "true") {
      return true;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredAgentAllowRelationshipWrites(
  enabled: boolean,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(AGENT_RELATIONSHIPS_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

/** Default off — Agent may only propose relationship writes when explicitly enabled. */
export function resolveInitialAgentAllowRelationshipWrites(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean {
  return readStoredAgentAllowRelationshipWrites(storage) ?? false;
}

export function setAndPersistAgentAllowRelationshipWrites(
  enabled: boolean,
): void {
  writeStoredAgentAllowRelationshipWrites(enabled);
  setAgentAllowRelationshipWritesState(enabled);
}

export function bootstrapAgentRelationshipsPreference(): boolean {
  const enabled = resolveInitialAgentAllowRelationshipWrites();
  setAgentAllowRelationshipWritesState(enabled);
  return enabled;
}
