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

  it("rejects invalid JSON without returning empty fields", () => {
    const result = parseKnowledgeSchema("{");
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("not valid JSON");
  });

  it("rejects non-object root", () => {
    const result = parseKnowledgeSchema("[]");
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("root must be a JSON object");
  });

  it("rejects missing fields on non-empty object", () => {
    const result = parseKnowledgeSchema('{"name":"x"}');
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("must include a fields array");
  });

  it("rejects fields that are not an array", () => {
    const result = parseKnowledgeSchema('{"fields":{}}');
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("fields must be an array");
  });

  it("rejects duplicate keys after trim", () => {
    const result = parseKnowledgeSchema(
      '{"fields":[{"key":"a","label":"A","type":"text"},{"key":" a ","label":"B","type":"number"}]}',
    );
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("duplicate field key");
  });

  it("rejects empty key or label", () => {
    expect(
      parseKnowledgeSchema(
        '{"fields":[{"key":"  ","label":"A","type":"text"}]}',
      ).ok,
    ).toBe(false);
    expect(
      parseKnowledgeSchema(
        '{"fields":[{"key":"a","label":" ","type":"text"}]}',
      ).ok,
    ).toBe(false);
  });

  it("rejects unsupported type", () => {
    const result = parseKnowledgeSchema(
      '{"fields":[{"key":"a","label":"A","type":"date"}]}',
    );
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("unsupported type");
  });

  it("distinguishes parse failure from legitimate empty schema", () => {
    const empty = parseKnowledgeSchema("{}");
    const failed = parseKnowledgeSchema("{");
    expect(empty).toEqual({ ok: true, fields: [] });
    expect(failed.ok).toBe(false);
  });
});

describe("serializeKnowledgeSchema", () => {
  it("emits canonical fields array JSON in order", () => {
    const fields: KnowledgeField[] = [
      { key: "age", label: "Age", type: "number" },
      { key: "title", label: "Title", type: "text" },
    ];
    const result = serializeKnowledgeSchema(fields);
    expect(result).toEqual({
      ok: true,
      json: '{"fields":[{"key":"age","label":"Age","type":"number"},{"key":"title","label":"Title","type":"text"}]}',
    });
  });

  it("rejects duplicate or empty keys on serialize", () => {
    expect(
      serializeKnowledgeSchema([
        { key: "a", label: "A", type: "text" },
        { key: "a", label: "B", type: "text" },
      ]).ok,
    ).toBe(false);
    expect(
      serializeKnowledgeSchema([{ key: " ", label: "A", type: "text" }]).ok,
    ).toBe(false);
  });
});

describe("parseKnowledgeCustomFields", () => {
  it("treats null, empty, and blank as {}", () => {
    expect(parseKnowledgeCustomFields(null)).toEqual({ ok: true, value: {} });
    expect(parseKnowledgeCustomFields(undefined)).toEqual({
      ok: true,
      value: {},
    });
    expect(parseKnowledgeCustomFields("")).toEqual({ ok: true, value: {} });
    expect(parseKnowledgeCustomFields("  ")).toEqual({ ok: true, value: {} });
  });

  it("parses objects and keeps unknown keys and nesting", () => {
    const result = parseKnowledgeCustomFields(
      '{"age":25,"orphan":{"nested":[1,2]},"flag":true}',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.age).toBe(25);
    expect(result.value.flag).toBe(true);
    expect(result.value.orphan).toEqual({ nested: [1, 2] });
  });

  it("rejects invalid JSON", () => {
    const result = parseKnowledgeCustomFields("{");
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("not valid JSON");
  });

  it("rejects non-object root", () => {
    const result = parseKnowledgeCustomFields("[1,2]");
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.error).toContain("root must be a JSON object");
  });

  it("does not silently convert failure into {}", () => {
    const result = parseKnowledgeCustomFields("null");
    expect(result.ok).toBe(false);
  });
});

describe("mergeKnowledgeCustomFields", () => {
  it("updates and adds schema keys while preserving orphans", () => {
    const baseline = {
      age: 25,
      old_field: "历史资料",
      nested: { note: "保留" },
    };
    const merged = mergeKnowledgeCustomFields(
      baseline,
      ["age", "nickname"],
      { age: 30, nickname: "Alex" },
    );

    expect(merged).toEqual({
      age: 30,
      old_field: "历史资料",
      nested: { note: "保留" },
      nickname: "Alex",
    });
    expect(baseline).toEqual({
      age: 25,
      old_field: "历史资料",
      nested: { note: "保留" },
    });
  });

  it("clears schema keys set to undefined without removing orphans", () => {
    const baseline = {
      age: 25,
      old_field: "历史资料",
      nested: { note: "保留" },
    };
    const merged = mergeKnowledgeCustomFields(
      baseline,
      ["age", "nickname"],
      { age: undefined, nickname: "Alex" },
    );

    expect(merged).toEqual({
      old_field: "历史资料",
      nested: { note: "保留" },
      nickname: "Alex",
    });
    expect(Object.prototype.hasOwnProperty.call(merged, "age")).toBe(false);
    expect(baseline.age).toBe(25);
  });

  it("clears schema keys omitted from formValues", () => {
    const baseline = { age: 25, orphan: true };
    const merged = mergeKnowledgeCustomFields(baseline, ["age"], {});
    expect(merged).toEqual({ orphan: true });
  });

  it("does not delete orphan keys absent from schemaKeys", () => {
    const baseline = { keep: 1, also: { x: 2 } };
    const merged = mergeKnowledgeCustomFields(baseline, ["age"], {
      age: 1,
    });
    expect(merged.keep).toBe(1);
    expect(merged.also).toEqual({ x: 2 });
    expect(merged.age).toBe(1);
  });
});
