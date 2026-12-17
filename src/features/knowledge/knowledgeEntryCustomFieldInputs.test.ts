import { describe, expect, it } from "vitest";
import {
  applyCustomFieldDraftValue,
  booleanDraftToChecked,
  numberDraftToInputValue,
  numberInputToDraftValue,
  shouldShowCustomFieldsPanel,
  textDraftToInputValue,
  textInputToDraftValue,
} from "./knowledgeEntryCustomFieldInputs";
import type { KnowledgeField } from "./knowledgeSchema";
import {
  areCustomFieldsDirty,
  prepareCustomFieldsJsonForSave,
} from "./knowledgeEntryCustomFieldsState";

const sampleFields: KnowledgeField[] = [
  { key: "title", label: "Title", type: "text" },
  { key: "bio", label: "Bio", type: "textarea" },
  { key: "age", label: "Age", type: "number" },
  { key: "alive", label: "Alive", type: "boolean" },
];

describe("knowledgeEntryCustomFieldInputs", () => {
  it("maps text/textarea empty to undefined and keeps non-empty", () => {
    expect(textInputToDraftValue("")).toBeUndefined();
    expect(textInputToDraftValue("   ")).toBeUndefined();
    expect(textInputToDraftValue("Knight")).toBe("Knight");
    expect(textDraftToInputValue(undefined)).toBe("");
    expect(textDraftToInputValue("x")).toBe("x");
  });

  it("maps number empty to undefined, keeps 0, rejects invalid", () => {
    expect(numberInputToDraftValue("")).toBeUndefined();
    expect(numberInputToDraftValue("  ")).toBeUndefined();
    expect(numberInputToDraftValue("0")).toBe(0);
    expect(numberInputToDraftValue("12.5")).toBe(12.5);
    expect(numberInputToDraftValue("abc")).toBeNull();
    expect(numberDraftToInputValue(0)).toBe("0");
    expect(numberDraftToInputValue(undefined)).toBe("");
  });

  it("treats boolean false as a real value, not unset", () => {
    expect(booleanDraftToChecked(true)).toBe(true);
    expect(booleanDraftToChecked(false)).toBe(false);
    expect(booleanDraftToChecked(undefined)).toBe(false);
  });

  it("applies immutable single-key updates without touching orphans in merge", () => {
    const baseline = {
      age: 25,
      old_field: "历史资料",
      nested: { note: "保留" },
    };
    const schemaKeys = ["age", "nickname"];
    const draft = { age: 25 };
    const nextDraft = applyCustomFieldDraftValue(draft, "age", 30);
    expect(nextDraft).toEqual({ age: 30 });
    expect(draft).toEqual({ age: 25 });
    expect(baseline.nested).toEqual({ note: "保留" });

    expect(areCustomFieldsDirty(baseline, schemaKeys, nextDraft)).toBe(true);
    expect(
      JSON.parse(
        prepareCustomFieldsJsonForSave(baseline, schemaKeys, nextDraft),
      ),
    ).toEqual({
      age: 30,
      old_field: "历史资料",
      nested: { note: "保留" },
    });

    const cleared = applyCustomFieldDraftValue(nextDraft, "age", undefined);
    expect(
      JSON.parse(
        prepareCustomFieldsJsonForSave(baseline, schemaKeys, cleared),
      ),
    ).toEqual({
      old_field: "历史资料",
      nested: { note: "保留" },
    });
  });

  it("preserves false and 0 through draft apply + merge", () => {
    const baseline = { alive: true, age: 1, orphan: "x" };
    const keys = ["alive", "age"];
    let draft = applyCustomFieldDraftValue({ alive: true, age: 1 }, "alive", false);
    draft = applyCustomFieldDraftValue(draft, "age", 0);
    expect(
      JSON.parse(prepareCustomFieldsJsonForSave(baseline, keys, draft)),
    ).toEqual({ alive: false, age: 0, orphan: "x" });
  });

  it("hides panel when blocked or empty; shows for builtin seeded fields", () => {
    expect(
      shouldShowCustomFieldsPanel(sampleFields, {
        customFieldsBlocked: false,
        typeIsBuiltin: false,
      }),
    ).toBe(true);
    expect(
      shouldShowCustomFieldsPanel(sampleFields, {
        customFieldsBlocked: true,
        typeIsBuiltin: false,
      }),
    ).toBe(false);
    expect(
      shouldShowCustomFieldsPanel(sampleFields, {
        customFieldsBlocked: false,
        typeIsBuiltin: true,
      }),
    ).toBe(true);
    expect(
      shouldShowCustomFieldsPanel([], {
        customFieldsBlocked: false,
        typeIsBuiltin: false,
      }),
    ).toBe(false);
  });
});
