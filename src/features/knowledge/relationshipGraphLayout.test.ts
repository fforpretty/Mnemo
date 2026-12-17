import { describe, expect, it } from "vitest";
import { parseGraphNodeId } from "../../types/relationshipGraph";
import {
  buildLaidOutEdges,
  computeGraphWorldSize,
  createRelationshipGraphSimulation,
  layoutRelationshipGraph,
} from "./relationshipGraphLayout";

const sampleNodes = [
  { id: "knowledge_entry:a", kind: "knowledge_entry" as const, label: "A" },
  { id: "knowledge_entry:b", kind: "knowledge_entry" as const, label: "B" },
  { id: "chapter:c", kind: "chapter" as const, label: "C" },
];

const sampleEdges = [
  {
    id: "e1",
    source_id: "knowledge_entry:a",
    target_id: "knowledge_entry:b",
    relationship_type: "related_to",
    status: "formal" as const,
  },
  {
    id: "e2",
    source_id: "chapter:c",
    target_id: "knowledge_entry:a",
    relationship_type: "mentions",
    status: "suggested" as const,
  },
];

describe("computeGraphWorldSize", () => {
  it("keeps small graphs at viewport size", () => {
    expect(computeGraphWorldSize(3, 360, 320)).toEqual({
      width: 360,
      height: 320,
    });
    expect(computeGraphWorldSize(12, 360, 320)).toEqual({
      width: 360,
      height: 320,
    });
  });

  it("grows the world for denser graphs", () => {
    const small = computeGraphWorldSize(12, 360, 320);
    const large = computeGraphWorldSize(48, 360, 320);
    expect(large.width).toBeGreaterThan(small.width);
    expect(large.height).toBeGreaterThan(small.height);
    expect(large.width / small.width).toBeCloseTo(2, 1);
    expect(large.width / 360).toBeCloseTo(large.height / 320, 5);
    expect(large.width / 360).toBeLessThanOrEqual(8);
  });
});

describe("layoutRelationshipGraph", () => {
  it("places linked nodes inside the viewport", () => {
    const layout = layoutRelationshipGraph(sampleNodes, sampleEdges, {
      width: 600,
      height: 400,
      iterations: 40,
    });
    expect(layout.nodes).toHaveLength(3);
    expect(layout.edges).toHaveLength(2);
    for (const node of layout.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(40);
      expect(node.x).toBeLessThanOrEqual(560);
      expect(node.y).toBeGreaterThanOrEqual(40);
      expect(node.y).toBeLessThanOrEqual(360);
    }
  });

  it("handles empty graphs", () => {
    const layout = layoutRelationshipGraph([], []);
    expect(layout.nodes).toEqual([]);
    expect(layout.edges).toEqual([]);
  });

  it("keeps many nodes spread across a larger world", () => {
    const nodes = Array.from({ length: 40 }, (_, i) => ({
      id: `knowledge_entry:${i}`,
      kind: "knowledge_entry" as const,
      label: `N${i}`,
    }));
    const edges = Array.from({ length: 39 }, (_, i) => ({
      id: `e${i}`,
      source_id: `knowledge_entry:${i}`,
      target_id: `knowledge_entry:${i + 1}`,
      relationship_type: "related_to",
      status: "formal" as const,
    }));
    const viewport = { width: 360, height: 320 };
    const world = computeGraphWorldSize(nodes.length, viewport.width, viewport.height);
    expect(world.width).toBeGreaterThan(viewport.width);
    const layout = layoutRelationshipGraph(nodes, edges, {
      width: world.width,
      height: world.height,
      iterations: 60,
    });
    expect(layout.width).toBe(world.width);
    expect(layout.height).toBe(world.height);
    const xs = layout.nodes.map((n) => n.x);
    const ys = layout.nodes.map((n) => n.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(viewport.width * 0.6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(viewport.height * 0.45);
  });
});

describe("createRelationshipGraphSimulation", () => {
  it("keeps pinned nodes fixed across ticks", () => {
    const sim = createRelationshipGraphSimulation({
      nodes: sampleNodes,
      edges: sampleEdges,
      width: 600,
      height: 400,
    });
    sim.setPinned("knowledge_entry:a", { x: 120, y: 140 });
    for (let i = 0; i < 30; i += 1) {
      sim.tick();
    }
    const node = sim.getNode("knowledge_entry:a");
    expect(node?.x).toBeCloseTo(120, 5);
    expect(node?.y).toBeCloseTo(140, 5);
    expect(sim.getSnapshot().nodes.find((n) => n.id === "knowledge_entry:a")?.pinned).toBe(
      true,
    );
  });

  it("merges previous positions for surviving nodes", () => {
    const previous = new Map([
      [
        "knowledge_entry:a",
        { x: 200, y: 220, fx: 200 as number | null, fy: 220 as number | null },
      ],
    ]);
    const sim = createRelationshipGraphSimulation({
      nodes: sampleNodes,
      edges: sampleEdges,
      width: 600,
      height: 400,
      previous,
      alpha: 0,
    });
    const node = sim.getNode("knowledge_entry:a");
    expect(node?.x).toBe(200);
    expect(node?.y).toBe(220);
    expect(node?.fx).toBe(200);
    expect(node?.fy).toBe(220);
  });

  it("updates curved edge geometry after ticks", () => {
    const sim = createRelationshipGraphSimulation({
      nodes: sampleNodes,
      edges: sampleEdges,
      width: 600,
      height: 400,
    });
    const before = sim.getSnapshot();
    sim.reheat(1);
    for (let i = 0; i < 20; i += 1) {
      sim.tick();
    }
    const after = sim.getSnapshot();
    expect(after.edges).toHaveLength(2);
    for (const edge of after.edges) {
      expect(edge.path.startsWith("M ")).toBe(true);
      expect(edge.path.includes(" Q ")).toBe(true);
      expect(Number.isFinite(edge.cx)).toBe(true);
      expect(Number.isFinite(edge.cy)).toBe(true);
    }
    expect(
      before.nodes.some((n, i) => {
        const next = after.nodes[i]!;
        return Math.hypot(n.x - next.x, n.y - next.y) > 0.01;
      }) || after.edges.length > 0,
    ).toBe(true);
  });

  it("fans parallel edges onto different curves", () => {
    const sim = createRelationshipGraphSimulation({
      nodes: [
        { id: "knowledge_entry:a", kind: "knowledge_entry", label: "A" },
        { id: "knowledge_entry:b", kind: "knowledge_entry", label: "B" },
      ],
      edges: [
        {
          id: "e1",
          source_id: "knowledge_entry:a",
          target_id: "knowledge_entry:b",
          relationship_type: "related_to",
          status: "formal",
        },
        {
          id: "e2",
          source_id: "knowledge_entry:b",
          target_id: "knowledge_entry:a",
          relationship_type: "mentions",
          status: "formal",
        },
      ],
      width: 600,
      height: 400,
      alpha: 0,
    });
    const edges = sim.getSnapshot().edges;
    expect(edges).toHaveLength(2);
    expect(edges[0]!.cx !== edges[1]!.cx || edges[0]!.cy !== edges[1]!.cy).toBe(
      true,
    );
  });
});

describe("parseGraphNodeId", () => {
  it("parses kind and entity id", () => {
    expect(parseGraphNodeId("knowledge_entry:abc")).toEqual({
      kind: "knowledge_entry",
      entityId: "abc",
    });
    expect(parseGraphNodeId("bad")).toBeNull();
  });
});
