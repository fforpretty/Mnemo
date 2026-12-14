/**
 * Per Agent chat session: selected writing excerpts attached as context chips.
 * Memory only (not persisted).
 */

export type AgentTextAttach = {
  id: string;
  text: string;
  /** Short label, e.g. chapter title. */
  sourceLabel: string;
  projectId?: string;
  chapterId?: string;
};

export const MAX_AGENT_TEXT_ATTACHES = 3;
export const MAX_AGENT_TEXT_ATTACH_CHARS = 2_000;

export type AttachTextResult =
  | { ok: true; attaches: AgentTextAttach[] }
  | {
      ok: false;
      reason: "empty" | "max" | "empty_session" | "duplicate";
      attaches: AgentTextAttach[];
    };

const attachesBySession = new Map<string, AgentTextAttach[]>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function cloneList(sessionId: string): AgentTextAttach[] {
  return [...(attachesBySession.get(sessionId) ?? [])];
}

function normalizeText(raw: string): string {
  return raw.replace(/\u00a0/g, " ").trim();
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `sel-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getTextAttaches(sessionId: string): AgentTextAttach[] {
  const id = sessionId.trim();
  if (!id) {
    return [];
  }
  return cloneList(id);
}

export function tryAttachText(
  sessionId: string,
  input: {
    text: string;
    sourceLabel: string;
    projectId?: string;
    chapterId?: string;
  },
): AttachTextResult {
  const id = sessionId.trim();
  if (!id) {
    return { ok: false, reason: "empty_session", attaches: [] };
  }
  let text = normalizeText(input.text);
  if (!text) {
    return { ok: false, reason: "empty", attaches: cloneList(id) };
  }
  if (text.length > MAX_AGENT_TEXT_ATTACH_CHARS) {
    text = text.slice(0, MAX_AGENT_TEXT_ATTACH_CHARS);
  }
  const sourceLabel = input.sourceLabel.trim() || "Selection";
  const current = cloneList(id);
  if (current.some((item) => item.text === text)) {
    return { ok: false, reason: "duplicate", attaches: current };
  }
  if (current.length >= MAX_AGENT_TEXT_ATTACHES) {
    return { ok: false, reason: "max", attaches: current };
  }
  const next: AgentTextAttach[] = [
    ...current,
    {
      id: makeId(),
      text,
      sourceLabel,
      projectId: input.projectId?.trim() || undefined,
      chapterId: input.chapterId?.trim() || undefined,
    },
  ];
  attachesBySession.set(id, next);
  notify();
  return { ok: true, attaches: [...next] };
}

export function removeTextAttach(
  sessionId: string,
  attachId: string,
): AgentTextAttach[] {
  const id = sessionId.trim();
  if (!id) {
    return [];
  }
  const next = cloneList(id).filter((item) => item.id !== attachId);
  if (next.length === 0) {
    attachesBySession.delete(id);
  } else {
    attachesBySession.set(id, next);
  }
  notify();
  return next;
}

export function clearTextAttaches(sessionId: string): void {
  const id = sessionId.trim();
  if (!id) {
    return;
  }
  if (attachesBySession.delete(id)) {
    notify();
  }
}

export function clearAllTextAttaches(): void {
  if (attachesBySession.size === 0) {
    return;
  }
  attachesBySession.clear();
  notify();
}

export function subscribeTextAttaches(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Format attaches for injection into the outgoing user message. */
export function formatTextAttachesForPrompt(
  attaches: AgentTextAttach[],
): string {
  if (attaches.length === 0) {
    return "";
  }
  const blocks = attaches.map((item, index) => {
    const n = index + 1;
    return `[Selected excerpt ${n} from "${item.sourceLabel}"]\n${item.text}`;
  });
  return `${blocks.join("\n\n")}\n\n`;
}
