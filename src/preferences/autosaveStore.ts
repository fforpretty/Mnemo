export const AUTOSAVE_STORAGE_KEY = "opalus.autosave.enabled";

let autosaveEnabled = true;
const listeners = new Set<(enabled: boolean) => void>();

export function getAutosaveEnabled(): boolean {
  return autosaveEnabled;
}

export function setAutosaveEnabledState(enabled: boolean): void {
  if (autosaveEnabled === enabled) {
    return;
  }
  autosaveEnabled = enabled;
  for (const listener of listeners) {
    listener(enabled);
  }
}

export function subscribeAutosaveEnabled(
  listener: (enabled: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readStoredAutosaveEnabled(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(AUTOSAVE_STORAGE_KEY);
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

export function writeStoredAutosaveEnabled(
  enabled: boolean,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(AUTOSAVE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export function resolveInitialAutosaveEnabled(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean {
  return readStoredAutosaveEnabled(storage) ?? true;
}

export function setAndPersistAutosaveEnabled(enabled: boolean): void {
  writeStoredAutosaveEnabled(enabled);
  setAutosaveEnabledState(enabled);
}

export function bootstrapAutosavePreference(): boolean {
  const enabled = resolveInitialAutosaveEnabled();
  setAutosaveEnabledState(enabled);
  return enabled;
}
