export const SIDEBAR_EXPANDED_STORAGE_KEY = "opalus.sidebar.expanded.v1";

let sidebarExpanded = true;
const listeners = new Set<(expanded: boolean) => void>();

export function getSidebarExpanded(): boolean {
  return sidebarExpanded;
}

export function setSidebarExpandedState(expanded: boolean): void {
  if (sidebarExpanded === expanded) {
    return;
  }
  sidebarExpanded = expanded;
  for (const listener of listeners) {
    listener(expanded);
  }
}

export function subscribeSidebarExpanded(
  listener: (expanded: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readStoredSidebarExpanded(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(SIDEBAR_EXPANDED_STORAGE_KEY);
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

export function writeStoredSidebarExpanded(
  expanded: boolean,
  storage: Pick<Storage, "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(SIDEBAR_EXPANDED_STORAGE_KEY, expanded ? "1" : "0");
  } catch {
    // ignore
  }
}

/** Default expanded — navigation stays visible until the user folds it. */
export function resolveInitialSidebarExpanded(
  storage: Pick<Storage, "getItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
): boolean {
  return readStoredSidebarExpanded(storage) ?? true;
}

export function setAndPersistSidebarExpanded(expanded: boolean): void {
  writeStoredSidebarExpanded(expanded);
  setSidebarExpandedState(expanded);
}

export function bootstrapSidebarExpandedPreference(): boolean {
  const expanded = resolveInitialSidebarExpanded();
  setSidebarExpandedState(expanded);
  return expanded;
}
