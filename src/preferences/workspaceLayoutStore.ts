/** Writing / Knowledge pane open flags and layout reset (localStorage). */

export const WRITING_OUTLINE_OPEN_KEY = "opalus.writing.outline-open.v1";
export const WRITING_PROPERTIES_OPEN_KEY = "opalus.writing.properties-open.v1";
export const WRITING_SPLIT_WIDTHS_KEY = "opalus.writing.split-widths.v1";

export const KNOWLEDGE_FILTERS_OPEN_KEY = "opalus.knowledge.filters-open.v1";
export const KNOWLEDGE_ENTRIES_OPEN_KEY = "opalus.knowledge.entries-open.v1";
export const KNOWLEDGE_DETAIL_OPEN_KEY = "opalus.knowledge.detail-open.v1";
export const KNOWLEDGE_GRAPH_OPEN_KEY = "opalus.knowledge.graph-open.v1";
export const KNOWLEDGE_SPLIT_WIDTHS_KEY = "opalus.knowledge.split-widths.v1";
export const KNOWLEDGE_ENTRY_PANE_HEIGHTS_KEY =
  "opalus.knowledge.entry-pane-heights.v1";

/** Fired on window when Settings resets workspace layout (or pane defaults change). */
export const WORKSPACE_LAYOUT_CHANGED_EVENT = "opalus:workspace-layout-changed";

export type WorkspacePaneDefaults = {
  writingOutlineOpen: boolean;
  writingPropertiesOpen: boolean;
  knowledgeFiltersOpen: boolean;
  knowledgeEntriesOpen: boolean;
  knowledgeDetailOpen: boolean;
  knowledgeGraphOpen: boolean;
};

export const DEFAULT_WORKSPACE_PANE_DEFAULTS: WorkspacePaneDefaults = {
  writingOutlineOpen: true,
  writingPropertiesOpen: false,
  knowledgeFiltersOpen: true,
  knowledgeEntriesOpen: true,
  knowledgeDetailOpen: true,
  knowledgeGraphOpen: false,
};

type FlagStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): FlagStorage | null {
  return typeof localStorage !== "undefined" ? localStorage : null;
}

export function readWorkspaceFlag(
  key: string,
  fallback: boolean,
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): boolean {
  if (!storage) {
    return fallback;
  }
  try {
    const raw = storage.getItem(key);
    if (raw === "1" || raw === "true") {
      return true;
    }
    if (raw === "0" || raw === "false") {
      return false;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function writeWorkspaceFlag(
  key: string,
  value: boolean,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(key, value ? "1" : "0");
  } catch {
    // ignore
  }
}

export function readWorkspacePaneDefaults(
  storage: Pick<Storage, "getItem"> | null = defaultStorage(),
): WorkspacePaneDefaults {
  const d = DEFAULT_WORKSPACE_PANE_DEFAULTS;
  return {
    writingOutlineOpen: readWorkspaceFlag(
      WRITING_OUTLINE_OPEN_KEY,
      d.writingOutlineOpen,
      storage,
    ),
    writingPropertiesOpen: readWorkspaceFlag(
      WRITING_PROPERTIES_OPEN_KEY,
      d.writingPropertiesOpen,
      storage,
    ),
    knowledgeFiltersOpen: readWorkspaceFlag(
      KNOWLEDGE_FILTERS_OPEN_KEY,
      d.knowledgeFiltersOpen,
      storage,
    ),
    knowledgeEntriesOpen: readWorkspaceFlag(
      KNOWLEDGE_ENTRIES_OPEN_KEY,
      d.knowledgeEntriesOpen,
      storage,
    ),
    knowledgeDetailOpen: readWorkspaceFlag(
      KNOWLEDGE_DETAIL_OPEN_KEY,
      d.knowledgeDetailOpen,
      storage,
    ),
    knowledgeGraphOpen: readWorkspaceFlag(
      KNOWLEDGE_GRAPH_OPEN_KEY,
      d.knowledgeGraphOpen,
      storage,
    ),
  };
}

export function writeWorkspacePaneDefaults(
  next: WorkspacePaneDefaults,
  storage: Pick<Storage, "setItem"> | null = defaultStorage(),
  options: { notify?: boolean } = {},
): void {
  writeWorkspaceFlag(WRITING_OUTLINE_OPEN_KEY, next.writingOutlineOpen, storage);
  writeWorkspaceFlag(
    WRITING_PROPERTIES_OPEN_KEY,
    next.writingPropertiesOpen,
    storage,
  );
  writeWorkspaceFlag(
    KNOWLEDGE_FILTERS_OPEN_KEY,
    next.knowledgeFiltersOpen,
    storage,
  );
  writeWorkspaceFlag(
    KNOWLEDGE_ENTRIES_OPEN_KEY,
    next.knowledgeEntriesOpen,
    storage,
  );
  writeWorkspaceFlag(
    KNOWLEDGE_DETAIL_OPEN_KEY,
    next.knowledgeDetailOpen,
    storage,
  );
  writeWorkspaceFlag(
    KNOWLEDGE_GRAPH_OPEN_KEY,
    next.knowledgeGraphOpen,
    storage,
  );
  if (options.notify !== false) {
    dispatchWorkspaceLayoutChanged();
  }
}

export function setAndPersistWorkspacePaneFlag(
  key: string,
  value: boolean,
): void {
  writeWorkspaceFlag(key, value);
  dispatchWorkspaceLayoutChanged();
}

export function resetWorkspaceLayout(
  storage: FlagStorage | null = defaultStorage(),
): WorkspacePaneDefaults {
  const defaults = { ...DEFAULT_WORKSPACE_PANE_DEFAULTS };
  writeWorkspacePaneDefaults(defaults, storage, { notify: false });
  if (storage) {
    for (const key of [
      WRITING_SPLIT_WIDTHS_KEY,
      KNOWLEDGE_SPLIT_WIDTHS_KEY,
      KNOWLEDGE_ENTRY_PANE_HEIGHTS_KEY,
    ]) {
      try {
        storage.removeItem(key);
      } catch {
        // ignore
      }
    }
  }
  dispatchWorkspaceLayoutChanged();
  return defaults;
}

export function dispatchWorkspaceLayoutChanged(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new CustomEvent(WORKSPACE_LAYOUT_CHANGED_EVENT));
}

export function subscribeWorkspaceLayoutChanged(
  listener: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(WORKSPACE_LAYOUT_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener(WORKSPACE_LAYOUT_CHANGED_EVENT, listener);
  };
}
