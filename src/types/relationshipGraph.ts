export type RelationshipGraphNodeKind = "knowledge_entry" | "chapter";

export type RelationshipGraphEdgeStatus = "formal" | "suggested";

export type RelationshipGraphNode = {
  id: string;
  kind: RelationshipGraphNodeKind | string;
  label: string;
  type_id?: string | null;
};

export type RelationshipGraphEdge = {
  id: string;
  source_id: string;
  target_id: string;
  relationship_type: string;
  status: RelationshipGraphEdgeStatus | string;
};

export type RelationshipGraphView = {
  project_id: string;
  nodes: RelationshipGraphNode[];
  edges: RelationshipGraphEdge[];
};

/** Parse `kind:uuid` node ids from the graph API. */
export function parseGraphNodeId(nodeId: string): {
  kind: string;
  entityId: string;
} | null {
  const idx = nodeId.indexOf(":");
  if (idx <= 0 || idx >= nodeId.length - 1) {
    return null;
  }
  return {
    kind: nodeId.slice(0, idx),
    entityId: nodeId.slice(idx + 1),
  };
}
