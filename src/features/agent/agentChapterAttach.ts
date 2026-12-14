/**
 * Per Agent chat session: Cursor-style chapter context attaches (memory only).
 */

export type AgentChapterAttach = {
  projectId: string;
  chapterId: string;
  title: string;
};

export const MAX_AGENT_CHAPTER_ATTACHES = 3;

export type AttachChapterResult =
  | { ok: true; attaches: AgentChapterAttach[] }
  | {
      ok: false;
      reason: "duplicate" | "max" | "empty_session";
      attaches: AgentChapterAttach[];
    };

const attachesBySession = new Map<string, AgentChapterAttach[]>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function cloneList(sessionId: string): AgentChapterAttach[] {
  return [...(attachesBySession.get(sessionId) ?? [])];
}

export function getChapterAttaches(sessionId: string): AgentChapterAttach[] {
  const id = sessionId.trim();
  if (!id) {
    return [];
  }
  return cloneList(id);
}

/**
 * Attach a chapter to the session. Cross-project attach replaces the list
 * with the new chapter (one project focus at a time). Max 3 chapters.
 */
export function tryAttachChapter(
  sessionId: string,
  attach: AgentChapterAttach,
): AttachChapterResult {
  const id = sessionId.trim();
  if (!id) {
    return { ok: false, reason: "empty_session", attaches: [] };
  }
  const projectId = attach.projectId.trim();
  const chapterId = attach.chapterId.trim();
  const title = attach.title.trim() || chapterId;
  if (!projectId || !chapterId) {
    return { ok: false, reason: "empty_session", attaches: cloneList(id) };
  }

  const current = cloneList(id);
  if (current.some((item) => item.chapterId === chapterId)) {
    return { ok: false, reason: "duplicate", attaches: current };
  }

  const sameProject = current.every((item) => item.projectId === projectId);
  let next: AgentChapterAttach[];
  if (current.length === 0 || sameProject) {
    if (current.length >= MAX_AGENT_CHAPTER_ATTACHES) {
      return { ok: false, reason: "max", attaches: current };
    }
    next = [...current, { projectId, chapterId, title }];
  } else {
    // Different project: replace the whole set with this chapter.
    next = [{ projectId, chapterId, title }];
  }

  attachesBySession.set(id, next);
  notify();
  return { ok: true, attaches: [...next] };
}

export function removeChapterAttach(
  sessionId: string,
  chapterId: string,
): AgentChapterAttach[] {
  const id = sessionId.trim();
  if (!id) {
    return [];
  }
  const next = cloneList(id).filter((item) => item.chapterId !== chapterId);
  if (next.length === 0) {
    attachesBySession.delete(id);
  } else {
    attachesBySession.set(id, next);
  }
  notify();
  return next;
}

export function clearChapterAttaches(sessionId: string): void {
  const id = sessionId.trim();
  if (!id) {
    return;
  }
  if (attachesBySession.delete(id)) {
    notify();
  }
}

export function clearAllChapterAttaches(): void {
  if (attachesBySession.size === 0) {
    return;
  }
  attachesBySession.clear();
  notify();
}

/** Drop a chapter from every session (delete / unavailable). */
export function removeChapterAttachEverywhere(chapterId: string): void {
  const target = chapterId.trim();
  if (!target) {
    return;
  }
  let changed = false;
  for (const [sessionId, list] of attachesBySession) {
    const next = list.filter((item) => item.chapterId !== target);
    if (next.length !== list.length) {
      changed = true;
      if (next.length === 0) {
        attachesBySession.delete(sessionId);
      } else {
        attachesBySession.set(sessionId, next);
      }
    }
  }
  if (changed) {
    notify();
  }
}

export function subscribeChapterAttaches(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
