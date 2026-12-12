import type { KnowledgeEntry } from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import {
  mergeKnowledgeCustomFields,
  parseKnowledgeCustomFields,
  parseKnowledgeSchema,
} from "./knowledgeSchema";
import type { CustomFieldsBlockReason } from "./knowledgeSchemaMessages";

export type EntryCustomFieldsOk = {
  ok: true;
  baseline: Record<string, unknown>;
  schemaKeys: string[];
  draft: Record<string, unknown>;
};

export type EntryCustomFieldsErr = {
  ok: false;
  reason: CustomFieldsBlockReason;
  /** Original stored JSON; never invent `{}` for writes. */
  rawCustomFields: string;
};

export type EntryCustomFieldsLoadResult = EntryCustomFieldsOk | EntryCustomFieldsErr;

/**
 * Stable JSON equality for dirty checks (key order independent).
 */
export function jsonValuesEqual(left: unknown, right: unknown): boolean {
  return stableSerialize(left) === stableSerialize(right);
}

function stableSerialize(value: unknown): string {
  return JSON.stringify(sortJson(value));
}

function sortJson(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(sortJson);
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortJson(record[key]);
  }
  return sorted;
}

/** Draft values for schema-managed keys only (orphans stay in baseline). */
export function pickSchemaFieldDraft(
  baseline: Record<string, unknown>,
  schemaKeys: readonly string[],
): Record<string, unknown> {
  const draft: Record<string, unknown> = {};
  for (const key of schemaKeys) {
    if (Object.prototype.hasOwnProperty.call(baseline, key)) {
      draft[key] = baseline[key];
    }
  }
  return draft;
}

export function loadEntryCustomFieldsState(
  entry: KnowledgeEntry,
  types: readonly KnowledgeType[],
): EntryCustomFieldsLoadResult {
  const knowledgeType = types.find((item) => item.id === entry.type_id);
  if (!knowledgeType) {
    return {
      ok: false,
      reason: { kind: "typeNotFound" },
      rawCustomFields: entry.custom_fields,
    };
  }

  const schema = parseKnowledgeSchema(knowledgeType.schema);
  if (!schema.ok) {
    return {
      ok: false,
      reason: { kind: "invalidSchema", schemaKind: schema.kind },
      rawCustomFields: entry.custom_fields,
    };
  }

  const custom = parseKnowledgeCustomFields(entry.custom_fields);
  if (!custom.ok) {
    return {
      ok: false,
      reason: { kind: "invalidCustomFields", fieldsKind: custom.kind },
      rawCustomFields: entry.custom_fields,
    };
  }

  const schemaKeys = schema.fields.map((field) => field.key);
  return {
    ok: true,
    baseline: custom.value,
    schemaKeys,
    draft: pickSchemaFieldDraft(custom.value, schemaKeys),
  };
}

export function areCustomFieldsDirty(
  baseline: Record<string, unknown>,
  schemaKeys: readonly string[],
  draft: Record<string, unknown>,
): boolean {
  const merged = mergeKnowledgeCustomFields(baseline, schemaKeys, draft);
  return !jsonValuesEqual(merged, baseline);
}

export function prepareCustomFieldsJsonForSave(
  baseline: Record<string, unknown>,
  schemaKeys: readonly string[],
  draft: Record<string, unknown>,
): string {
  const merged = mergeKnowledgeCustomFields(baseline, schemaKeys, draft);
  return JSON.stringify(merged);
}
