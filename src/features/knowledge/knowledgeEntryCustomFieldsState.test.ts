import { describe, expect, it } from "vitest";
import type { KnowledgeEntry } from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import {
  areCustomFieldsDirty,
  jsonValuesEqual,
  loadEntryCustomFieldsState,
  pickSchemaFieldDraft,
  prepareCustomFieldsJsonForSave,
} from "./knowledgeEntryCustomFieldsState";

function makeType(overrides: Partial<KnowledgeType> & Pick<KnowledgeType, "id" | "schema">): KnowledgeType {
  return {
    project_id: "proj",
    name: "Custom",
    description: "",
    is_builtin: false,
    created_at: "t",
    ...overrides,
  };
}

function makeEntry(
  overrides: Partial<KnowledgeEntry> & Pick<KnowledgeEntry, "custom_fields" | "type_id">,
): KnowledgeEntry {
  return {
    id: "entry-1",
    project_id: "proj",
    name: "Alice",
    summary: "",
    content: "body",
    created_at: "t",
    updated_at: "t",
    ...overrides,
  };
}

describe("jsonValuesEqual", () => {
  it("ignores object key order", () => {
    expect(jsonValuesEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(jsonValuesEqual({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe("loadEntryCustomFieldsState", () => {
  it("builds baseline, schemaKeys, and schema-only draft", () => {
    const type = makeType({
      id: "type-1",
      schema:
        '{"fields":[{"key":"age","label":"Age","type":"number"},{"key":"nick","label":"Nick","type":"text"}]}',
    });
    const entry = makeEntry({
      type_id: "type-1",
      custom_fields:
        '{"age":25,"old_field":"历史","nested":{"note":"keep"},"nick":"A"}',
    });

    const loaded = loadEntryCustomFieldsState(entry, [type]);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.schemaKeys).toEqual(["age", "nick"]);
    expect(loaded.baseline).toEqual({
      age: 25,
      old_field: "历史",
      nested: { note: "keep" },
      nick: "A",
    });
    expect(loaded.draft).toEqual({ age: 25, nick: "A" });
    expect(Object.prototype.hasOwnProperty.call(loaded.draft, "old_field")).toBe(
      false,
    );
  });

  it("accepts empty schemas", () => {
    const typeA = makeType({ id: "t", schema: "{}" });
    const typeB = makeType({ id: "t", schema: '{"fields":[]}' });
    const entry = makeEntry({
      type_id: "t",
      custom_fields: '{"orphan":1}',
    });
    const a = loadEntryCustomFieldsState(entry, [typeA]);
    const b = loadEntryCustomFieldsState(entry, [typeB]);
    expect(a.ok && a.schemaKeys).toEqual([]);
    expect(b.ok && b.schemaKeys).toEqual([]);
    expect(a.ok && a.baseline).toEqual({ orphan: 1 });
  });

  it("rejects invalid custom_fields without inventing {}", () => {
    const type = makeType({ id: "t", schema: '{"fields":[]}' });
    const entry = makeEntry({ type_id: "t", custom_fields: "{" });
    const loaded = loadEntryCustomFieldsState(entry, [type]);
    expect(loaded.ok).toBe(false);
    if (loaded.ok) {
      return;
    }
    expect(loaded.rawCustomFields).toBe("{");
    expect(loaded.reason).toEqual({
      kind: "invalidCustomFields",
      fieldsKind: "invalidJson",
    });
  });

  it("rejects invalid schema without treating as empty", () => {
    const type = makeType({ id: "t", schema: "{" });
    const entry = makeEntry({ type_id: "t", custom_fields: "{}" });
    const loaded = loadEntryCustomFieldsState(entry, [type]);
    expect(loaded.ok).toBe(false);
    if (loaded.ok) {
      return;
    }
    expect(loaded.reason).toEqual({
      kind: "invalidSchema",
      schemaKind: "invalidJson",
    });
  });
});

describe("areCustomFieldsDirty / prepareCustomFieldsJsonForSave", () => {
  const baseline = {
    age: 25,
    old_field: "历史资料",
    nested: { note: "保留" },
  };
  const schemaKeys = ["age", "nickname"];

  it("is not dirty when draft matches baseline schema values", () => {
    const draft = pickSchemaFieldDraft(baseline, schemaKeys);
    expect(areCustomFieldsDirty(baseline, schemaKeys, draft)).toBe(false);
  });

  it("is dirty when only a schema field changes", () => {
    expect(
      areCustomFieldsDirty(baseline, schemaKeys, { age: 30 }),
    ).toBe(true);
  });

  it("preserves orphans and nested objects on save", () => {
    const json = prepareCustomFieldsJsonForSave(baseline, schemaKeys, {
      age: 30,
      nickname: "Alex",
    });
    expect(JSON.parse(json)).toEqual({
      age: 30,
      old_field: "历史资料",
      nested: { note: "保留" },
      nickname: "Alex",
    });
  });

  it("clears one schema field without removing orphans", () => {
    const json = prepareCustomFieldsJsonForSave(baseline, schemaKeys, {
      age: undefined,
    } as Record<string, unknown>);
    expect(JSON.parse(json)).toEqual({
      old_field: "历史资料",
      nested: { note: "保留" },
    });
  });

  it("marks dirty for body-only vs fields-only combinations", () => {
    const draft = pickSchemaFieldDraft(baseline, schemaKeys);
    expect(areCustomFieldsDirty(baseline, schemaKeys, draft)).toBe(false);
    expect(
      areCustomFieldsDirty(baseline, schemaKeys, { ...draft, age: 99 }),
    ).toBe(true);
    // Simultaneous body+fields is a workspace concern; fields side still dirty:
    expect(
      areCustomFieldsDirty(baseline, schemaKeys, {
        age: 30,
        nickname: "Alex",
      }),
    ).toBe(true);
  });

  it("body-only equivalent: unchanged draft keeps same custom_fields JSON semantics", () => {
    const draft = pickSchemaFieldDraft(baseline, schemaKeys);
    const json = prepareCustomFieldsJsonForSave(baseline, schemaKeys, draft);
    expect(jsonValuesEqual(JSON.parse(json), baseline)).toBe(true);
  });
});

describe("discard / baseline update scenarios (pure)", () => {
  it("discard restores schema draft from baseline", () => {
    const baseline = { age: 25, orphan: true };
    const schemaKeys = ["age"];
    const edited = { age: 99 };
    expect(areCustomFieldsDirty(baseline, schemaKeys, edited)).toBe(true);
    const restored = pickSchemaFieldDraft(baseline, schemaKeys);
    expect(restored).toEqual({ age: 25 });
    expect(areCustomFieldsDirty(baseline, schemaKeys, restored)).toBe(false);
  });

  it("save success replaces baseline from server payload", () => {
    const previousBaseline = { age: 25, orphan: "x" };
    const schemaKeys = ["age"];
    const savedJson = prepareCustomFieldsJsonForSave(previousBaseline, schemaKeys, {
      age: 40,
    });
    const nextBaseline = JSON.parse(savedJson) as Record<string, unknown>;
    const nextDraft = pickSchemaFieldDraft(nextBaseline, schemaKeys);
    expect(nextBaseline).toEqual({ age: 40, orphan: "x" });
    expect(areCustomFieldsDirty(nextBaseline, schemaKeys, nextDraft)).toBe(
      false,
    );
  });

  it("entry switch uses a fresh load result (no inherited draft)", () => {
    const type = makeType({
      id: "t",
      schema: '{"fields":[{"key":"age","label":"Age","type":"number"}]}',
    });
    const entryA = makeEntry({
      type_id: "t",
      custom_fields: '{"age":1,"keep":"a"}',
    });
    const entryB = makeEntry({
      id: "entry-2",
      type_id: "t",
      custom_fields: '{"age":2,"keep":"b"}',
    });
    const a = loadEntryCustomFieldsState(entryA, [type]);
    const b = loadEntryCustomFieldsState(entryB, [type]);
    expect(a.ok && a.draft).toEqual({ age: 1 });
    expect(b.ok && b.draft).toEqual({ age: 2 });
    expect(a.ok && a.baseline.keep).toBe("a");
    expect(b.ok && b.baseline.keep).toBe("b");
  });
});
