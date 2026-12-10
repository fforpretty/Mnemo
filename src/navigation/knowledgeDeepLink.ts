export type KnowledgeDeepLink = {
  projectId: string;
  entryId: string;
};

let pending: KnowledgeDeepLink | null = null;

export function setKnowledgeDeepLink(link: KnowledgeDeepLink): void {
  pending = link;
}

/** Read without clearing. */
export function peekKnowledgeDeepLink(): KnowledgeDeepLink | null {
  return pending;
}

/** Take and clear the pending deep link. */
export function consumeKnowledgeDeepLink(): KnowledgeDeepLink | null {
  const next = pending;
  pending = null;
  return next;
}
