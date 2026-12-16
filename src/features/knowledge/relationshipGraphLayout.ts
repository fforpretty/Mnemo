import type {
  RelationshipGraphEdge,
  RelationshipGraphNode,
} from "../../types/relationshipGraph";

export type LaidOutNode = RelationshipGraphNode & {
  x: number;
  y: number;
};

export type LaidOutEdge = RelationshipGraphEdge & {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type GraphLayout = {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
};

type SimNode = LaidOutNode & { vx: number; vy: number };

/**
 * Lightweight force layout (no external deps). Deterministic enough for UI:
 * circular seed + a few repulsion / spring / centering iterations.
 */
export function layoutRelationshipGraph(
  nodes: RelationshipGraphNode[],
  edges: RelationshipGraphEdge[],
  options?: { width?: number; height?: number; iterations?: number },
): GraphLayout {
  const width = options?.width ?? 720;
  const height = options?.height ?? 480;
  const iterations = options?.iterations ?? 80;
  const cx = width / 2;
  const cy = height / 2;

  if (nodes.length === 0) {
    return { nodes: [], edges: [], width, height };
  }

  const sim: SimNode[] = nodes.map((node, index) => {
    const angle = (Math.PI * 2 * index) / nodes.length - Math.PI / 2;
    const radius = Math.min(width, height) * 0.32;
    return {
      ...node,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
    };
  });
  const byId = new Map(sim.map((n) => [n.id, n]));

  const linked = edges
    .map((edge) => {
      const a = byId.get(edge.source_id);
      const b = byId.get(edge.target_id);
      if (!a || !b) {
        return null;
      }
      return { edge, a, b };
    })
    .filter((row): row is { edge: RelationshipGraphEdge; a: SimNode; b: SimNode } =>
      row !== null,
    );

  const repulsion = 2800;
  const springLength = 110;
  const springStrength = 0.045;
  const damping = 0.82;
  const centerPull = 0.012;

  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < sim.length; i += 1) {
      for (let j = i + 1; j < sim.length; j += 1) {
        const a = sim[i]!;
        const b = sim[j]!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 16) {
          distSq = 16;
          dx = 0.1;
          dy = 0.1;
        }
        const force = repulsion / distSq;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }
    }

    for (const { a, b } of linked) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const stretch = dist - springLength;
      const force = stretch * springStrength;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    for (const node of sim) {
      node.vx += (cx - node.x) * centerPull;
      node.vy += (cy - node.y) * centerPull;
      node.vx *= damping;
      node.vy *= damping;
      node.x += node.vx;
      node.y += node.vy;
      node.x = Math.min(width - 40, Math.max(40, node.x));
      node.y = Math.min(height - 40, Math.max(40, node.y));
    }
  }

  const laidNodes: LaidOutNode[] = sim.map(({ vx: _vx, vy: _vy, ...node }) => node);
  const laidEdges: LaidOutEdge[] = linked.map(({ edge, a, b }) => ({
    ...edge,
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
  }));

  return { nodes: laidNodes, edges: laidEdges, width, height };
}
