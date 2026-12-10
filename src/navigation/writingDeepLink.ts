export type WritingDeepLink = {
  projectId: string;
  chapterId: string;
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
