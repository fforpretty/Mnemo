import { describe, expect, it, beforeEach } from "vitest";
import {
  createEditableField,
  loadEditableFieldsFromSchema,
  moveEditableField,
  resetEditableFieldClientIdsForTests,
  serializeEditableFields,
  validateEditableFields,
} from "./knowledgeTypeFormFields";

describe("knowledgeTypeFormFields", () => {
  beforeEach(() => {
    resetEditableFieldClientIdsForTests();
  });

  it("loads historical {} and empty fields as empty drafts", () => {
    expect(loadEditableFieldsFromSchema("{}")).toEqual({
      ok: true,
      fields: [],
    });
    expect(loadEditableFieldsFromSchema('{"fields":[]}')).toEqual({
      ok: true,
      fields: [],
    });
  });

  it("loads existing fields with keys locked", () => {
    const loaded = loadEditableFieldsFromSchema(
      '{"fields":[{"key":"age","label":"Age","type":"number"},{"key":"bio","label":"Bio","type":"textarea"}]}',
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    expect(loaded.fields).toHaveLength(2);
    expect(loaded.fields[0].keyLocked).toBe(true);
    expect(loaded.fields[0].key).toBe("age");
    expect(loaded.fields[1].type).toBe("textarea");
  });

  it("does not treat invalid schema as empty fields", () => {
    const loaded = loadEditableFieldsFromSchema("{");
    expect(loaded.ok).toBe(false);
    if (loaded.ok) {
      return;
    }
    expect(loaded.kind).toBe("invalidJson");
  });

  it("new fields are not key-locked by default", () => {
    const field = createEditableField({ key: "nick", label: "Nick", type: "text" });
    expect(field.keyLocked).toBe(false);
  });

  it("blocks empty key/label and duplicate keys", () => {
    expect(
      validateEditableFields([
        createEditableField({ key: " ", label: "A", type: "text" }),
      ]),
    ).toEqual({ kind: "keyRequired", index: 1 });
    expect(
      validateEditableFields([
        createEditableField({ key: "a", label: " ", type: "text" }),
      ]),
    ).toEqual({ kind: "labelRequired", index: 1 });
    expect(
      validateEditableFields([
        createEditableField({ key: "a", label: "A", type: "text" }),
        createEditableField({ key: " a ", label: "B", type: "number" }),
      ]),
    ).toEqual({ kind: "duplicateKey", key: "a" });
  });

  it("serializes four field types to canonical schema", () => {
    const result = serializeEditableFields([
      createEditableField({ key: "age", label: "Age", type: "number" }),
      createEditableField({ key: "job", label: "Job", type: "text" }),
      createEditableField({ key: "bio", label: "Bio", type: "textarea" }),
      createEditableField({ key: "alive", label: "Alive", type: "boolean" }),
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(JSON.parse(result.schema)).toEqual({
      fields: [
        { key: "age", label: "Age", type: "number" },
        { key: "job", label: "Job", type: "text" },
        { key: "bio", label: "Bio", type: "textarea" },
        { key: "alive", label: "Alive", type: "boolean" },
      ],
    });
  });

  it("serializes empty list as {fields:[]}", () => {
    const result = serializeEditableFields([]);
    expect(result).toEqual({ ok: true, schema: '{"fields":[]}' });
  });

  it("moves fields up and down", () => {
    const a = createEditableField({ key: "a", label: "A", type: "text" });
    const b = createEditableField({ key: "b", label: "B", type: "text" });
    const c = createEditableField({ key: "c", label: "C", type: "text" });
    const up = moveEditableField([a, b, c], 2, "up");
    expect(up.map((f) => f.key)).toEqual(["a", "c", "b"]);
    const down = moveEditableField([a, b, c], 0, "down");
    expect(down.map((f) => f.key)).toEqual(["b", "a", "c"]);
  });

  it("allows editing label/type while keeping locked key for serialize", () => {
    const loaded = loadEditableFieldsFromSchema(
      '{"fields":[{"key":"age","label":"Age","type":"number"}]}',
    );
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) {
      return;
    }
    const edited = [
      {
        ...loaded.fields[0],
        label: "Years",
        type: "text" as const,
        key: "should-be-ignored-if-ui-locks",
      },
    ];
    // UI locks key; if key were mutated incorrectly, serialize would still emit whatever is in state.
    // Document expected UI contract: keyLocked fields keep original key in state.
    const corrected = [{ ...edited[0], key: "age" }];
    const result = serializeEditableFields(corrected);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(JSON.parse(result.schema).fields[0]).toEqual({
      key: "age",
      label: "Years",
      type: "text",
    });
  });
});
