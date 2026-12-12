import { describe, expect, it } from "vitest";
import {
  mergeKnowledgeCustomFields,
  parseKnowledgeCustomFields,
  parseKnowledgeSchema,
  serializeKnowledgeSchema,
  type KnowledgeField,
} from "./knowledgeSchema";

describe("parseKnowledgeSchema", () => {
  it("treats historical {} as empty fields", () => {
    const result = parseKnowledgeSchema("{}");
    expect(result).toEqual({ ok: true, fields: [] });
  });

  it("parses empty fields array", () => {
    const result = parseKnowledgeSchema('{"fields":[]}');
    expect(result).toEqual({ ok: true, fields: [] });
  });

  it("parses all four field types and trims key/label", () => {
    const result = parseKnowledgeSchema(`{
      "fields": [
        { "key": "age", "label": "Age", "type": "number" },
        { "key": " occupation ", "label": " Job ", "type": "text" },
        { "key": "bio", "label": "Bio", "type": "textarea" },
        { "key": "alive", "label": "Alive", "type": "boolean" }
      ]
    }`);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.fields).toEqual([
      { key: "age", label: "Age", type: "number" },
      { key: "occupation", label: "Job", type: "text" },
      { key: "bio", label: "Bio", type: "textarea" },
      { key: "alive", label: "Alive", type: "boolean" },
    ]);
  });

  it("rejects invalid JSON with a stable kind", () => {
    const result = parseKnowledgeSchema("{");
    expect(result).toEqual({ ok: false, kind: "invalidJson" });
  });

  it("rejects non-object root", () => {
    const result = parseKnowledgeSchema("[]");
    expect(result).toEqual({ ok: false, kind: "rootNotObject" });
  });

  it("rejects missing fields on non-empty object", () => {
    const result = parseKnowledgeSchema('{"name":"x"}');
    expect(result).toEqual({ ok: false, kind: "missingFields" });
  });

  it("rejects fields that are not an array", () => {
    const result = parseKnowledgeSchema('{"fields":{}}');
    expect(result).toEqual({ ok: false, kind: "fieldsNotArray" });
  });

  it("rejects duplicate keys after trim", () => {
    const result = parseKnowledgeSchema(
      '{"fields":[{"key":"a","label":"A","type":"text"},{"key":" a ","label":"B","type":"number"}]}',
    );
    expect(result).toEqual({ ok: false, kind: "duplicateKey" });
  });

  it("rejects empty key or label", () => {
    expect(
      parseKnowledgeSchema(
        '{"fields":[{"key":"  ","label":"A","type":"text"}]}',
      ),
    ).toEqual({ ok: false, kind: "fieldPropertyEmpty" });
    expect(
      parseKnowledgeSchema(
        '{"fields":[{"key":"a","label":" ","type":"text"}]}',
      ),
    ).toEqual({ ok: false, kind: "fieldPropertyEmpty" });
  });

  it("rejects unsupported type", () => {
    const result = parseKnowledgeSchema(
      '{"fields":[{"key":"a","label":"A","type":"date"}]}',
    );
    expect(result).toEqual({ ok: false, kind: "unsupportedType" });
  });

  it("distinguishes parse failure from legitimate empty schema", () => {
    const empty = parseKnowledgeSchema("{}");
    const failed = parseKnowledgeSchema("{");
    expect(empty).toEqual({ ok: true, fields: [] });
    expect(failed.ok).toBe(false);
  });
});

describe("serializeKnowledgeSchema", () => {
  it("serializes canonical JSON", () => {
    const fields: KnowledgeField[] = [
      { key: "age", label: "Age", type: "number" },
    ];
    const result = serializeKnowledgeSchema(fields);
    expect(result).toEqual({
      ok: true,
      json: '{"fields":[{"key":"age","label":"Age","type":"number"}]}',
    });
  });

  it("rejects empty key/label with kinds", () => {
    expect(
      serializeKnowledgeSchema([{ key: " ", label: "A", type: "text" }]),
    ).toEqual({ ok: false, kind: "keyEmpty" });
    expect(
      serializeKnowledgeSchema([{ key: "a", label: " ", type: "text" }]),
    ).toEqual({ ok: false, kind: "labelEmpty" });
  });
});

describe("parseKnowledgeCustomFields", () => {
  it("treats blank as empty object", () => {
    expect(parseKnowledgeCustomFields(null)).toEqual({ ok: true, value: {} });
    expect(parseKnowledgeCustomFields("  ")).toEqual({ ok: true, value: {} });
  });

  it("rejects invalid JSON with a stable kind", () => {
    expect(parseKnowledgeCustomFields("{")).toEqual({
      ok: false,
      kind: "invalidJson",
    });
  });

  it("rejects non-object root", () => {
    expect(parseKnowledgeCustomFields("[]")).toEqual({
      ok: false,
      kind: "rootNotObject",
    });
  });
});

describe("mergeKnowledgeCustomFields", () => {
  it("updates schema keys and preserves orphans", () => {
    const merged = mergeKnowledgeCustomFields(
      { age: 1, orphan: "keep" },
      ["age"],
      { age: 2 },
    );
    expect(merged).toEqual({ age: 2, orphan: "keep" });
  });
});
