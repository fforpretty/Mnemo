export const AUTOSAVE_DELAY_STORAGE_KEY = "opalus.autosave.delayMs";

export const AUTOSAVE_DELAY_PRESETS_MS = [1000, 2000, 5000, 10000] as const;

export type AutosaveDelayMs = (typeof AUTOSAVE_DELAY_PRESETS_MS)[number];

/** Keep in sync with `DEFAULT_AUTOSAVE_DEBOUNCE_MS` in chapterSaveController. */
export const DEFAULT_AUTOSAVE_DELAY_MS: AutosaveDelayMs = 2000;

let autosaveDelayMs: AutosaveDelayMs = DEFAULT_AUTOSAVE_DELAY_MS;
const listeners = new Set<(delayMs: AutosaveDelayMs) => void>();

export function isAutosaveDelayMs(value: number): value is AutosaveDelayMs {
  return (AUTOSAVE_DELAY_PRESETS_MS as readonly number[]).includes(value);
}

export function getAutosaveDelayMs(): AutosaveDelayMs {
  return autosaveDelayMs;
}

export function setAutosaveDelayMsState(delayMs: AutosaveDelayMs): void {
  if (autosaveDelayMs === delayMs) {
    return;
  }
  autosaveDelayMs = delayMs;
  for (const listener of listeners) {
    listener(delayMs);
  }
}

export function subscribeAutosaveDelayMs(
  listener: (delayMs: AutosaveDelayMs) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readStoredAutosaveDelayMs(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): AutosaveDelayMs | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(AUTOSAVE_DELAY_STORAGE_KEY);
    if (raw == null) {
      return null;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && isAutosaveDelayMs(parsed)) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStoredAutosaveDelayMs(
  delayMs: AutosaveDelayMs,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(AUTOSAVE_DELAY_STORAGE_KEY, String(delayMs));
  } catch {
    // ignore
  }
}

export function resolveInitialAutosaveDelayMs(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): AutosaveDelayMs {
  return readStoredAutosaveDelayMs(storage) ?? DEFAULT_AUTOSAVE_DELAY_MS;
}

export function setAndPersistAutosaveDelayMs(delayMs: AutosaveDelayMs): void {
  writeStoredAutosaveDelayMs(delayMs);
  setAutosaveDelayMsState(delayMs);
}

export function bootstrapAutosaveDelayPreference(): AutosaveDelayMs {
  const delayMs = resolveInitialAutosaveDelayMs();
  setAutosaveDelayMsState(delayMs);
  return delayMs;
}
