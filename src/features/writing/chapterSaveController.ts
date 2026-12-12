/** Idle delay before autosave. Writing pauses are often >1s; keep this unobtrusive. */
export const DEFAULT_AUTOSAVE_DEBOUNCE_MS = 2000;
export const DEFAULT_RETRY_DELAYS_MS = [1000, 3000, 8000] as const;

export type ChapterSaveStatus = "clean" | "dirty" | "saving" | "error";

export type ChapterSaveControllerDeps = {
  debounceMs?: number;
  retryDelaysMs?: readonly number[];
  /**
   * When false, `schedule()` marks dirty but does not debounce-autosave.
   * Manual `saveNow` / leave `flush` still persist. Defaults to true.
   */
  isAutosaveEnabled?: () => boolean;
  getDraft: () => string;
  getBaseline: () => string;
  /** Persist a content snapshot. Must reject/throw on failure. */
  persist: (snapshot: string) => Promise<void>;
  onStatusChange?: (status: ChapterSaveStatus) => void;
  /** Pass `null` to clear; otherwise the raw failure for locale-aware formatting. */
  onError?: (error: unknown | null) => void;
  /** Called synchronously after a successful persist, before follow-up checks. */
  onBaselineCommit?: (snapshot: string) => void;
};

export type ChapterSaveController = {
  /** Draft changed by the user; schedule debounce autosave when needed. */
  schedule: () => void;
  /** Manual Save / Retry: cancel timers and persist immediately (no auto-retry on failure). */
  saveNow: () => Promise<boolean>;
  /** Cancel timers, await in-flight work, keep saving until draft matches baseline or fail. */
  flush: () => Promise<boolean>;
  /** Cancel timers/pending and invalidate in-flight callbacks. */
  cancel: () => void;
  /** True when leave/switch must treat content as not safely persisted. */
  needsPersist: () => boolean;
  isSaving: () => boolean;
};

type SaveReason = "autosave" | "manual" | "retry" | "followup" | "flush";

export function createChapterSaveController(
  deps: ChapterSaveControllerDeps,
): ChapterSaveController {
  const debounceMs = deps.debounceMs ?? DEFAULT_AUTOSAVE_DEBOUNCE_MS;
  const retryDelaysMs = deps.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;

  let generation = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let inFlightSnapshot: string | null = null;
  let pending = false;
  /** How many auto-retries have been scheduled after failures (0..length). */
  let retryAttempt = 0;
  let chain: Promise<void> = Promise.resolve();

  function clearDebounce(): void {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  function clearRetry(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function clearTimers(): void {
    clearDebounce();
    clearRetry();
  }

  function draftMatchesBaseline(): boolean {
    return deps.getDraft() === deps.getBaseline();
  }

  function needsPersist(): boolean {
    return (
      inFlight ||
      pending ||
      debounceTimer !== null ||
      retryTimer !== null ||
      !draftMatchesBaseline()
    );
  }

  function enqueue(work: () => Promise<void>): Promise<void> {
    const next = chain.then(work, work);
    chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  function scheduleRetry(gen: number): void {
    if (retryAttempt >= retryDelaysMs.length) {
      return;
    }
    const delay = retryDelaysMs[retryAttempt]!;
    retryAttempt += 1;
    clearRetry();
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (gen !== generation) {
        return;
      }
      void enqueue(async () => {
        await runSave("retry", gen);
      });
    }, delay);
  }

  async function runSave(reason: SaveReason, gen: number): Promise<boolean> {
    if (gen !== generation) {
      return false;
    }

    if (inFlight) {
      pending = deps.getDraft() !== inFlightSnapshot;
      return false;
    }

    if (draftMatchesBaseline()) {
      pending = false;
      deps.onError?.(null);
      deps.onStatusChange?.("clean");
      return true;
    }

    const snapshot = deps.getDraft();
    inFlight = true;
    inFlightSnapshot = snapshot;
    pending = false;
    deps.onError?.(null);
    deps.onStatusChange?.("saving");

    try {
      await deps.persist(snapshot);
      if (gen !== generation) {
        return false;
      }

      deps.onBaselineCommit?.(snapshot);
      retryAttempt = 0;
      clearRetry();

      if (deps.getDraft() !== snapshot) {
        pending = true;
      }

      inFlight = false;
      inFlightSnapshot = null;

      if (gen !== generation) {
        return false;
      }

      if (pending || !draftMatchesBaseline()) {
        pending = false;
        return runSave(reason === "flush" ? "flush" : "followup", gen);
      }

      deps.onStatusChange?.("clean");
      return true;
    } catch (error) {
      if (gen !== generation) {
        return false;
      }

      inFlight = false;
      inFlightSnapshot = null;
      deps.onStatusChange?.("error");
      deps.onError?.(error);

      const allowAutoRetry =
        reason === "autosave" || reason === "retry" || reason === "followup";

      if (allowAutoRetry && retryAttempt < retryDelaysMs.length) {
        scheduleRetry(gen);
        return false;
      }

      return false;
    }
  }

  function schedule(): void {
    const gen = generation;
    retryAttempt = 0;
    clearRetry();

    if (inFlight) {
      pending = deps.getDraft() !== inFlightSnapshot;
      // Do not flip UI to clean/dirty over an active save; keep "saving".
      return;
    }

    if (draftMatchesBaseline()) {
      clearDebounce();
      deps.onError?.(null);
      deps.onStatusChange?.("clean");
      return;
    }

    deps.onStatusChange?.("dirty");
    clearDebounce();

    const autosaveOn = deps.isAutosaveEnabled?.() ?? true;
    if (!autosaveOn) {
      return;
    }

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (gen !== generation) {
        return;
      }
      void enqueue(async () => {
        await runSave("autosave", gen);
      });
    }, debounceMs);
  }

  async function saveNow(): Promise<boolean> {
    const gen = generation;
    clearTimers();
    retryAttempt = 0;

    let result = false;
    await enqueue(async () => {
      if (gen !== generation) {
        result = false;
        return;
      }
      result = await runSave("manual", gen);
    });
    return result;
  }

  async function flush(): Promise<boolean> {
    const gen = generation;
    clearTimers();
    // Suppress auto-retry for flush attempts; failure surfaces to the caller.
    retryAttempt = retryDelaysMs.length;

    let result = false;
    await enqueue(async () => {
      if (gen !== generation) {
        result = false;
        return;
      }
      result = await runSave("flush", gen);
    });
    return result;
  }

  function cancel(): void {
    generation += 1;
    clearTimers();
    inFlight = false;
    inFlightSnapshot = null;
    pending = false;
    retryAttempt = 0;
    chain = Promise.resolve();
  }

  return {
    schedule,
    saveNow,
    flush,
    cancel,
    needsPersist,
    isSaving: () => inFlight,
  };
}
