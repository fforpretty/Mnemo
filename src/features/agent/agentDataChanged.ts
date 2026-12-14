/**
 * Lightweight bus so Agent WRITE confirmations can refresh Writing / Home /
 * Knowledge without remounting pages.
 */

export type AgentDataChangedDetail = {
  toolId?: string;
  /** Bound / affected project when known; null for global creates. */
  projectId?: string | null;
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
