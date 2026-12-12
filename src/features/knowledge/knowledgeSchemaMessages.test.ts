import { beforeEach, describe, expect, it } from "vitest";
import { setLocaleState } from "../../i18n";
import {
  formatCustomFieldsBlockReason,
  formatKnowledgeCustomFieldsFailure,
  formatKnowledgeSchemaFailure,
} from "./knowledgeSchemaMessages";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("formatKnowledgeSchemaFailure", () => {
  it("maps known kinds without English parser diagnostics", () => {
    expect(formatKnowledgeSchemaFailure("invalidJson", "en-US")).toBe(
      "Schema is not valid JSON.",
    );
    expect(formatKnowledgeSchemaFailure("invalidJson", "zh-Hans")).toBe(
      "结构不是有效的 JSON。",
    );
    expect(formatKnowledgeSchemaFailure("duplicateKey", "en-US")).not.toMatch(
      /knowledge type schema/i,
    );
  });
});

describe("formatCustomFieldsBlockReason", () => {
  it("localizes structured block reasons in both locales", () => {
    const schemaBlock = {
      kind: "invalidSchema" as const,
      schemaKind: "invalidJson" as const,
    };
    const en = formatCustomFieldsBlockReason(schemaBlock, "en-US");
    const zh = formatCustomFieldsBlockReason(schemaBlock, "zh-Hans");
    expect(en).toContain("Schema is not valid JSON.");
    expect(zh).toContain("结构不是有效的 JSON。");
    expect(en).not.toMatch(/Invalid knowledge type schema/i);
    expect(zh).not.toMatch(/Invalid knowledge type schema/i);
  });

  it("maps typeNotFound and custom fields kinds", () => {
    expect(
      formatCustomFieldsBlockReason({ kind: "typeNotFound" }, "zh-Hans"),
    ).toBe("找不到此条目的知识类型。");
    expect(
      formatKnowledgeCustomFieldsFailure("rootNotObject", "en-US"),
    ).toBe("Custom fields root must be a JSON object.");
  });
});
