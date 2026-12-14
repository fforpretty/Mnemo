/**
 * Lightweight bus so Agent WRITE results can refresh Writing / Home /
 * Knowledge without remounting pages.
 */

export type AgentDataChangedDetail = {
  toolId?: string;
  /** Bound / affected project when known; null for global creates. */
  projectId?: string | null;
  /** Single chapter body/metadata change when known. */
  chapterId?: string | null;
  /** Multiple chapters touched in one task (e.g. batch WRITE). */
  chapterIds?: string[];
};

type Listener = (detail: AgentDataChangedDetail) => void;

const listeners = new Set<Listener>();

export function notifyAgentDataChanged(
  detail: AgentDataChangedDetail = {},
): void {
  for (const listener of [...listeners]) {
    listener(detail);
  }
}

export function subscribeAgentDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Open editors reload on any Agent mutation for the same project (or when
 * project is unknown). Prefer refreshing over showing stale body/metadata.
 */
export function shouldReloadOpenProjectSurface(
  detail: AgentDataChangedDetail,
  openProjectId: string,
): boolean {
  if (detail.projectId != null && detail.projectId !== "" && detail.projectId !== openProjectId) {
    return false;
  }
  return true;
}

/** @deprecated Use shouldReloadOpenProjectSurface — kept for call-site clarity. */
export function shouldReloadChapterEditor(
  detail: AgentDataChangedDetail,
  open: { projectId: string; chapterId: string },
): boolean {
  return shouldReloadOpenProjectSurface(detail, open.projectId);
}
