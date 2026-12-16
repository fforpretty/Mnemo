import { describe, expect, it } from "vitest";
import { parseGraphNodeId } from "../../types/relationshipGraph";
import { layoutRelationshipGraph } from "./relationshipGraphLayout";

describe("layoutRelationshipGraph", () => {
  it("places linked nodes inside the viewport", () => {
    const layout = layoutRelationshipGraph(
      [
        { id: "knowledge_entry:a", kind: "knowledge_entry", label: "A" },
        { id: "knowledge_entry:b", kind: "knowledge_entry", label: "B" },
        { id: "chapter:c", kind: "chapter", label: "C" },
      ],
      [
        {
          id: "e1",
          source_id: "knowledge_entry:a",
          target_id: "knowledge_entry:b",
          relationship_type: "related_to",
          status: "formal",
        },
        {
          id: "e2",
          source_id: "chapter:c",
          target_id: "knowledge_entry:a",
          relationship_type: "mentions",
          status: "suggested",
        },
      ],
      { width: 600, height: 400, iterations: 40 },
    );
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
