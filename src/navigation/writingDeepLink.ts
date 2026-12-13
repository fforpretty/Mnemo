export type WritingDeepLink = {
  projectId: string;
  /**
   * When omitted or null, open the Writing project workspace without selecting
   * a chapter (C3 Agent project bind / project-only navigation).
   */
  chapterId?: string | null;
};

let pending: WritingDeepLink | null = null;

export function setWritingDeepLink(link: WritingDeepLink): void {
  pending = link;
}

/** Read without clearing. */
export function peekWritingDeepLink(): WritingDeepLink | null {
  return pending;
}

/** Take and clear the pending deep link. */
export function consumeWritingDeepLink(): WritingDeepLink | null {
  const next = pending;
  pending = null;
  return next;
}
