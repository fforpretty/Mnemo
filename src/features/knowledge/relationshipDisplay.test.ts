import { describe, expect, it } from "vitest";
import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
} from "../../types/relationship";
import {
  displayRelationshipDescription,
  groupRelationshipRows,
  localizeRelationshipType,
  type EntryRelationshipRow,
  type RelationshipRow,
} from "./relationshipDisplay";

function entryRel(
  partial: Partial<EntryRelationshipView> &
    Pick<EntryRelationshipView, "id" | "direction"> & {
      otherId: string;
      otherName: string;
      relationship_type?: string;
    },
): EntryRelationshipRow {
  const other = {
    id: partial.otherId,
    project_id: "p1",
    type_id: "t1",
    name: partial.otherName,
    summary: "",
    custom_fields: "{}",
    created_at: "",
    updated_at: "",
  };
  const self = {
    id: "self",
    project_id: "p1",
    type_id: "t1",
    name: "Self",
    summary: "",
    custom_fields: "{}",
    created_at: "",
    updated_at: "",
  };
  const outgoing = partial.direction === "outgoing";
  return {
    kind: "entry",
    relationship: {
      id: partial.id,
      project_id: "p1",
      source_type: "knowledge_entry",
      source_id: outgoing ? "self" : partial.otherId,
      target_type: "knowledge_entry",
      target_id: outgoing ? partial.otherId : "self",
      relationship_type: partial.relationship_type ?? "mentions",
      description: partial.description ?? "",
      created_at: "",
      direction: partial.direction,
      source_entry: outgoing ? self : other,
      target_entry: outgoing ? other : self,
    },
  };
}

function chapterRel(id: string): RelationshipRow {
  const chapter: ChapterEntryRelationshipView = {
    id,
    project_id: "p1",
    source_type: "chapter",
    source_id: "c1",
    target_type: "knowledge_entry",
    target_id: "self",
    relationship_type: "mentions",
    description: "",
    created_at: "",
    direction: "incoming",
    chapter: {
      id: "c1",
      project_id: "p1",
      volume_id: "v1",
      parent_id: null,
      title: "Chapter 1",
      sort_order: 0,
      status: "draft",
      word_count: 0,
      created_at: "",
      updated_at: "",
    },
    entry: {
      id: "self",
      project_id: "p1",
      type_id: "t1",
      name: "Self",
      summary: "",
      custom_fields: "{}",
      created_at: "",
      updated_at: "",
    },
  };
  return { kind: "chapter", relationship: chapter };
}

describe("groupRelationshipRows", () => {
  it("merges matching out+in edges into one mutual item", () => {
    const rows: RelationshipRow[] = [
      entryRel({
        id: "out1",
        direction: "outgoing",
        otherId: "d1",
        otherName: "Darcy",
      }),
      entryRel({
        id: "in1",
        direction: "incoming",
        otherId: "d1",
        otherName: "Darcy",
      }),
    ];
    const items = groupRelationshipRows(rows);
    expect(items).toHaveLength(1);
    expect(items[0]?.mode).toBe("mutual");
  });

  it("keeps unpaired directions as single items", () => {
    const rows: RelationshipRow[] = [
      entryRel({
        id: "out1",
        direction: "outgoing",
        otherId: "d1",
        otherName: "Darcy",
      }),
      chapterRel("ch1"),
    ];
    const items = groupRelationshipRows(rows);
    expect(items.map((item) => item.mode)).toEqual(["single", "single"]);
  });

  it("prefers pairing same relationship_type", () => {
    const rows: RelationshipRow[] = [
      entryRel({
        id: "out-m",
        direction: "outgoing",
        otherId: "d1",
        otherName: "Darcy",
        relationship_type: "mentions",
      }),
      entryRel({
        id: "out-r",
        direction: "outgoing",
        otherId: "d1",
        otherName: "Darcy",
        relationship_type: "related_to",
      }),
      entryRel({
        id: "in-m",
        direction: "incoming",
        otherId: "d1",
        otherName: "Darcy",
        relationship_type: "mentions",
      }),
    ];
    const items = groupRelationshipRows(rows);
    expect(items).toHaveLength(2);
    const mutual = items.find((item) => item.mode === "mutual");
    expect(mutual?.mode === "mutual" && mutual.outgoing.relationship.id).toBe(
      "out-m",
    );
    expect(mutual?.mode === "mutual" && mutual.incoming.relationship.id).toBe(
      "in-m",
    );
  });
});

describe("localizeRelationshipType", () => {
  it("maps known types and leaves custom types", () => {
    const translate = (key: string) =>
      key === "knowledge.relationships.type.mentions" ? "提及" : key;
    expect(localizeRelationshipType("mentions", translate)).toBe("提及");
    expect(localizeRelationshipType("custom_bond", translate)).toBe(
      "custom_bond",
    );
  });
});

describe("displayRelationshipDescription", () => {
  it("localizes accepted-suggestion machine text", () => {
    const translate = (key: string, params?: Record<string, string>) => {
      if (key === "knowledge.relationships.acceptedSuggestion") {
        return `来自推荐：${params?.reason ?? ""}`;
      }
      if (key === "knowledge.relationships.reasonShort.otherMentions") {
        return "对方提到本条目";
      }
      return key;
    };
    expect(
      displayRelationshipDescription(
        "Accepted suggestion (other_mentions_name)",
        translate,
      ),
    ).toBe("来自推荐：对方提到本条目");
  });

  it("returns null for empty descriptions", () => {
    const translate = (key: string) => key;
    expect(displayRelationshipDescription("  ", translate)).toBeNull();
  });
});
