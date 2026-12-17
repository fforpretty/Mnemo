export const FIND_CASE_SENSITIVE_STORAGE_KEY =
  "opalus.editor.findCaseSensitive";

let findCaseSensitive = false;
const listeners = new Set<(enabled: boolean) => void>();

export function getFindCaseSensitive(): boolean {
  return findCaseSensitive;
}

export function setFindCaseSensitiveState(enabled: boolean): void {
  if (findCaseSensitive === enabled) {
    return;
  }
  findCaseSensitive = enabled;
  for (const listener of listeners) {
    listener(enabled);
  }
}

export function subscribeFindCaseSensitive(
  listener: (enabled: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readStoredFindCaseSensitive(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(FIND_CASE_SENSITIVE_STORAGE_KEY);
    if (raw === "1" || raw === "true") {
      return true;
    }
    if (raw === "0" || raw === "false") {
      return false;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredFindCaseSensitive(
  enabled: boolean,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(FIND_CASE_SENSITIVE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export function resolveInitialFindCaseSensitive(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean {
  return readStoredFindCaseSensitive(storage) ?? false;
}

export function setAndPersistFindCaseSensitive(enabled: boolean): void {
  writeStoredFindCaseSensitive(enabled);
  setFindCaseSensitiveState(enabled);
}

export function bootstrapFindCaseSensitivePreference(): boolean {
  const enabled = resolveInitialFindCaseSensitive();
  setFindCaseSensitiveState(enabled);
  return enabled;
}
