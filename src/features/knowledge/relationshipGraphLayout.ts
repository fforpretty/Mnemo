import type {
  RelationshipGraphEdge,
  RelationshipGraphNode,
} from "../../types/relationshipGraph";

export type LaidOutNode = RelationshipGraphNode & {
  x: number;
  y: number;
  /** When set, the node is pinned and skipped by integration. */
  pinned?: boolean;
};

export type LaidOutEdge = RelationshipGraphEdge & {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Quadratic curve control point (fan-out for parallel edges). */
  cx: number;
  cy: number;
  /** SVG path `M … Q …`. */
  path: string;
};

export type GraphLayout = {
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
  width: number;
  height: number;
};

export type SimNodeState = RelationshipGraphNode & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
};

export type RelationshipGraphSimulation = {
  tick: () => boolean;
  reheat: (alpha?: number) => void;
  setSize: (width: number, height: number) => void;
  setPinned: (id: string, position: { x: number; y: number } | null) => void;
  clearPins: () => void;
  reseed: () => void;
  getAlpha: () => number;
  getSnapshot: () => GraphLayout;
  getNode: (id: string) => SimNodeState | undefined;
};

type PreviousNodeState = {
  x: number;
  y: number;
  fx: number | null;
  fy: number | null;
};

const BASE_REPULSION = 2800;
const BASE_SPRING_LENGTH = 120;
const SPRING_STRENGTH = 0.04;
const DAMPING = 0.82;
const CENTER_PULL = 0.01;
const ALPHA_MIN = 0.0015;
const DEFAULT_ALPHA = 1;
const DEFAULT_ALPHA_DECAY = 0.022;
const INSET = 40;
const NODE_RADIUS = 16;
const CURVE_GAP = 18;
/** About this many nodes fit comfortably in the visible canvas at scale 1. */
const WORLD_VIEWPORT_CAPACITY = 12;
/** Cap so huge graphs stay navigable without multi-megapixel SVG worlds. */
const WORLD_SCALE_MAX = 8;

/**
 * Layout world size relative to the visible canvas.
 * Small graphs stay viewport-sized; denser graphs grow (~√n) so nodes are not
 * crushed into the panel rectangle. Pan/zoom explores the larger world.
 */
export function computeGraphWorldSize(
  nodeCount: number,
  viewportWidth: number,
  viewportHeight: number,
): { width: number; height: number } {
  const vw = Math.max(1, viewportWidth);
  const vh = Math.max(1, viewportHeight);
  const n = Math.max(nodeCount, 0);
  const scale = Math.min(
    WORLD_SCALE_MAX,
    Math.max(1, Math.sqrt(n / WORLD_VIEWPORT_CAPACITY)),
  );
  return {
    width: Math.max(1, Math.round(vw * scale)),
    height: Math.max(1, Math.round(vh * scale)),
  };
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function trimEndpoint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  trim: number,
): { x: number; y: number } {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist <= trim * 2 + 1) {
    return { x: x0 + dx * 0.5, y: y0 + dy * 0.5 };
  }
  const t = trim / dist;
  return { x: x0 + dx * t, y: y0 + dy * t };
}

/** Build curved edge geometry with fan-out for multi-edges on the same pair. */
export function buildLaidOutEdges(
  edges: RelationshipGraphEdge[],
  nodesById: Map<string, { x: number; y: number }>,
): LaidOutEdge[] {
  const groups = new Map<string, RelationshipGraphEdge[]>();
  for (const edge of edges) {
    if (!nodesById.has(edge.source_id) || !nodesById.has(edge.target_id)) {
      continue;
    }
    const key = pairKey(edge.source_id, edge.target_id);
    const list = groups.get(key);
    if (list) {
      list.push(edge);
    } else {
      groups.set(key, [edge]);
    }
  }

  const laid: LaidOutEdge[] = [];
  for (const group of groups.values()) {
    const count = group.length;
    group.forEach((edge, index) => {
      const source = nodesById.get(edge.source_id)!;
      const target = nodesById.get(edge.target_id)!;
      const start = trimEndpoint(
        source.x,
        source.y,
        target.x,
        target.y,
        NODE_RADIUS,
      );
      const end = trimEndpoint(
        target.x,
        target.y,
        source.x,
        source.y,
        NODE_RADIUS,
      );
      const mx = (start.x + end.x) / 2;
      const my = (start.y + end.y) / 2;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const len = Math.max(Math.hypot(dx, dy), 1);
      const nx = -dy / len;
      const ny = dx / len;
      // Center the fan around the straight midline.
      const offset = (index - (count - 1) / 2) * CURVE_GAP;
      // Keep direction consistent relative to undirected pair ordering.
      const sign =
        edge.source_id <= edge.target_id ? 1 : -1;
      const cx = mx + nx * offset * sign;
      const cy = my + ny * offset * sign;
      laid.push({
        ...edge,
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        cx,
        cy,
        path: `M ${start.x} ${start.y} Q ${cx} ${cy} ${end.x} ${end.y}`,
      });
    });
  }
  return laid;
}

function seedPosition(
  index: number,
  count: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const cx = width / 2;
  const cy = height / 2;
  const angle = (Math.PI * 2 * index) / Math.max(count, 1) - Math.PI / 2;
  const radius = Math.min(width, height) * 0.32;
  return {
    x: cx + Math.cos(angle) * radius,
    y: cy + Math.sin(angle) * radius,
  };
}

function clampToBounds(
  value: number,
  min: number,
  max: number,
): number {
  return Math.min(max, Math.max(min, value));
}

export type CreateSimulationOptions = {
  nodes: RelationshipGraphNode[];
  edges: RelationshipGraphEdge[];
  width?: number;
  height?: number;
  previous?: ReadonlyMap<string, PreviousNodeState> | null;
  alpha?: number;
  alphaDecay?: number;
};

/**
 * Steppable force simulation (no external deps).
 * Call tick() from rAF until it returns false (cooled).
 */
export function createRelationshipGraphSimulation(
  options: CreateSimulationOptions,
): RelationshipGraphSimulation {
  let width = options.width ?? 720;
  let height = options.height ?? 480;
  let alpha = options.alpha ?? DEFAULT_ALPHA;
  const alphaDecay = options.alphaDecay ?? DEFAULT_ALPHA_DECAY;
  const graphNodes = options.nodes;
  const graphEdges = options.edges;
  const previous = options.previous ?? null;

  const sim: SimNodeState[] = graphNodes.map((node, index) => {
    const prior = previous?.get(node.id);
    const seeded = seedPosition(index, graphNodes.length, width, height);
    const x = clampToBounds(prior?.x ?? seeded.x, INSET, width - INSET);
    const y = clampToBounds(prior?.y ?? seeded.y, INSET, height - INSET);
    const fx =
      prior?.fx != null
        ? clampToBounds(prior.fx, INSET, width - INSET)
        : null;
    const fy =
      prior?.fy != null
        ? clampToBounds(prior.fy, INSET, height - INSET)
        : null;
    return {
      ...node,
      x: fx ?? x,
      y: fy ?? y,
      vx: 0,
      vy: 0,
      fx,
      fy,
    };
  });

  const byId = new Map(sim.map((n) => [n.id, n]));

  type Linked = {
    edge: RelationshipGraphEdge;
    a: SimNodeState;
    b: SimNodeState;
  };

  const linked: Linked[] = [];
  for (const edge of graphEdges) {
    const a = byId.get(edge.source_id);
    const b = byId.get(edge.target_id);
    if (a && b) {
      linked.push({ edge, a, b });
    }
  }

  const density = Math.max(sim.length, 1);
  const repulsion = BASE_REPULSION * (1 + density / 18);
  const springLength =
    BASE_SPRING_LENGTH + Math.min(80, density * 2.2);

  function applyForces(): void {
    const cx = width / 2;
    const cy = height / 2;
    const energy = alpha;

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
        const force = (repulsion / distSq) * energy;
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
      const force = stretch * SPRING_STRENGTH * energy;
      const fx = (dx / dist) * force;
      const fy = (dy / dist) * force;
      a.vx += fx;
      a.vy += fy;
      b.vx -= fx;
      b.vy -= fy;
    }

    for (const node of sim) {
      if (node.fx != null && node.fy != null) {
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
        continue;
      }
      node.vx += (cx - node.x) * CENTER_PULL * energy;
      node.vy += (cy - node.y) * CENTER_PULL * energy;
      node.vx *= DAMPING;
      node.vy *= DAMPING;
      node.x += node.vx;
      node.y += node.vy;
      node.x = clampToBounds(node.x, INSET, width - INSET);
      node.y = clampToBounds(node.y, INSET, height - INSET);
    }
  }

  function getSnapshot(): GraphLayout {
    const nodes: LaidOutNode[] = sim.map((node) => ({
      id: node.id,
      kind: node.kind,
      label: node.label,
      type_id: node.type_id,
      x: node.x,
      y: node.y,
      pinned: node.fx != null && node.fy != null,
    }));
    const pos = new Map(sim.map((n) => [n.id, { x: n.x, y: n.y }]));
    const edges = buildLaidOutEdges(
      linked.map(({ edge }) => edge),
      pos,
    );
    return { nodes, edges, width, height };
  }

  return {
    tick() {
      if (sim.length === 0) {
        alpha = 0;
        return false;
      }
      if (alpha < ALPHA_MIN) {
        alpha = 0;
        return false;
      }
      applyForces();
      alpha *= 1 - alphaDecay;
      if (alpha < ALPHA_MIN) {
        alpha = 0;
        return false;
      }
      return true;
    },
    reheat(nextAlpha = DEFAULT_ALPHA) {
      alpha = Math.max(alpha, Math.min(1, nextAlpha));
    },
    setSize(nextWidth, nextHeight) {
      const nw = Math.max(1, nextWidth);
      const nh = Math.max(1, nextHeight);
      const sx = nw / width;
      const sy = nh / height;
      width = nw;
      height = nh;
      for (const node of sim) {
        node.x *= sx;
        node.y *= sy;
        if (node.fx != null) {
          node.fx *= sx;
        }
        if (node.fy != null) {
          node.fy *= sy;
        }
        if (node.fx != null && node.fy != null) {
          node.fx = clampToBounds(node.fx, INSET, width - INSET);
          node.fy = clampToBounds(node.fy, INSET, height - INSET);
          node.x = node.fx;
          node.y = node.fy;
        } else {
          node.x = clampToBounds(node.x, INSET, width - INSET);
          node.y = clampToBounds(node.y, INSET, height - INSET);
        }
      }
    },
    setPinned(id, position) {
      const node = byId.get(id);
      if (!node) {
        return;
      }
      if (position == null) {
        node.fx = null;
        node.fy = null;
        return;
      }
      node.fx = clampToBounds(position.x, INSET, width - INSET);
      node.fy = clampToBounds(position.y, INSET, height - INSET);
      node.x = node.fx;
      node.y = node.fy;
      node.vx = 0;
      node.vy = 0;
    },
    clearPins() {
      for (const node of sim) {
        node.fx = null;
        node.fy = null;
      }
    },
    reseed() {
      for (let index = 0; index < sim.length; index += 1) {
        const node = sim[index]!;
        const seeded = seedPosition(index, sim.length, width, height);
        node.x = seeded.x;
        node.y = seeded.y;
        node.vx = 0;
        node.vy = 0;
        node.fx = null;
        node.fy = null;
      }
      alpha = DEFAULT_ALPHA;
    },
    getAlpha() {
      return alpha;
    },
    getSnapshot,
    getNode(id) {
      return byId.get(id);
    },
  };
}

/** Capture pin/position state for merging into a new simulation. */
export function snapshotSimulationPrevious(
  sim: RelationshipGraphSimulation,
): Map<string, PreviousNodeState> {
  const layout = sim.getSnapshot();
  const map = new Map<string, PreviousNodeState>();
  for (const node of layout.nodes) {
    const live = sim.getNode(node.id);
    map.set(node.id, {
      x: node.x,
      y: node.y,
      fx: live?.fx ?? null,
      fy: live?.fy ?? null,
    });
  }
  return map;
}

/**
 * Batch layout helper (compat): create a simulation and tick N times.
 */
export function layoutRelationshipGraph(
  nodes: RelationshipGraphNode[],
  edges: RelationshipGraphEdge[],
  options?: { width?: number; height?: number; iterations?: number },
): GraphLayout {
  const iterations = options?.iterations ?? 80;
  const sim = createRelationshipGraphSimulation({
    nodes,
    edges,
    width: options?.width,
    height: options?.height,
    alpha: 1,
    alphaDecay: 0.028,
  });
  for (let i = 0; i < iterations; i += 1) {
    if (!sim.tick()) {
      break;
    }
  }
  return sim.getSnapshot();
}
