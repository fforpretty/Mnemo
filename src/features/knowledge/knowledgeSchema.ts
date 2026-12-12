/**
 * Frontend helpers for KnowledgeType.schema and KnowledgeEntry.custom_fields (ADR-016).
 * Pure parse / serialize / merge — no UI or Tauri coupling.
 */

export type KnowledgeFieldType = "text" | "textarea" | "number" | "boolean";

export type KnowledgeField = {
  key: string;
  label: string;
  type: KnowledgeFieldType;
};

/** Stable failure kinds for schema / custom_fields parse+serialize (no English diagnostics). */
export type KnowledgeSchemaFailureKind =
  | "invalidJson"
  | "rootNotObject"
  | "missingFields"
  | "unsupportedProperty"
  | "fieldsNotArray"
  | "fieldNotObject"
  | "fieldMissingProperty"
  | "fieldPropertyNotString"
  | "fieldPropertyEmpty"
  | "unsupportedType"
  | "duplicateKey"
  | "keyEmpty"
  | "labelEmpty";

export type KnowledgeCustomFieldsFailureKind =
  | "invalidJson"
  | "rootNotObject";

export type KnowledgeSchemaParseResult =
  | { ok: true; fields: KnowledgeField[] }
  | { ok: false; kind: KnowledgeSchemaFailureKind };

export type KnowledgeCustomFieldsParseResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; kind: KnowledgeCustomFieldsFailureKind };

export type KnowledgeSchemaSerializeResult =
  | { ok: true; json: string }
  | { ok: false; kind: KnowledgeSchemaFailureKind };

const ALLOWED_FIELD_TYPES: readonly KnowledgeFieldType[] = [
  "text",
  "textarea",
  "number",
  "boolean",
];

function isKnowledgeFieldType(value: string): value is KnowledgeFieldType {
  return (ALLOWED_FIELD_TYPES as readonly string[]).includes(value);
}

/**
 * Parse KnowledgeType.schema JSON.
 * Legacy `{}` → empty fields. Invalid input fails explicitly (never silent empty).
 */
export function parseKnowledgeSchema(raw: string): KnowledgeSchemaParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, kind: "invalidJson" };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, kind: "rootNotObject" };
  }

  const object = parsed as Record<string, unknown>;
  const keys = Object.keys(object);

  if (keys.length === 0) {
    // Historical empty schema.
    return { ok: true, fields: [] };
  }

  if (!Object.prototype.hasOwnProperty.call(object, "fields")) {
    return { ok: false, kind: "missingFields" };
  }

  for (const key of keys) {
    if (key !== "fields") {
      return { ok: false, kind: "unsupportedProperty" };
    }
  }

  const fieldsRaw = object.fields;
  if (!Array.isArray(fieldsRaw)) {
    return { ok: false, kind: "fieldsNotArray" };
  }

  const fields: KnowledgeField[] = [];
  const seenKeys = new Set<string>();

  for (let index = 0; index < fieldsRaw.length; index += 1) {
    const field = fieldsRaw[index];
    if (
      field === null ||
      typeof field !== "object" ||
      Array.isArray(field)
    ) {
      return { ok: false, kind: "fieldNotObject" };
    }

    const record = field as Record<string, unknown>;
    const keyResult = requiredTrimmedString(record, "key");
    if (!keyResult.ok) {
      return keyResult;
    }
    const labelResult = requiredTrimmedString(record, "label");
    if (!labelResult.ok) {
      return labelResult;
    }
    const typeResult = requiredTrimmedString(record, "type");
    if (!typeResult.ok) {
      return typeResult;
    }

    if (!isKnowledgeFieldType(typeResult.value)) {
      return { ok: false, kind: "unsupportedType" };
    }

    if (seenKeys.has(keyResult.value)) {
      return { ok: false, kind: "duplicateKey" };
    }
    seenKeys.add(keyResult.value);

    fields.push({
      key: keyResult.value,
      label: labelResult.value,
      type: typeResult.value,
    });
  }

  return { ok: true, fields };
}

/**
 * Serialize fields to canonical `{"fields":[...]}` JSON.
 */
export function serializeKnowledgeSchema(
  fields: KnowledgeField[],
): KnowledgeSchemaSerializeResult {
  const seenKeys = new Set<string>();
  const normalized: KnowledgeField[] = [];

  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const key = field.key.trim();
    const label = field.label.trim();
    const type = field.type;

    if (!key) {
      return { ok: false, kind: "keyEmpty" };
    }
    if (!label) {
      return { ok: false, kind: "labelEmpty" };
    }
    if (!isKnowledgeFieldType(type)) {
      return { ok: false, kind: "unsupportedType" };
    }
    if (seenKeys.has(key)) {
      return { ok: false, kind: "duplicateKey" };
    }
    seenKeys.add(key);
    normalized.push({ key, label, type });
  }

  return {
    ok: true,
    json: JSON.stringify({ fields: normalized }),
  };
}

/**
 * Parse KnowledgeEntry.custom_fields JSON object.
 * Blank → {}. Does not strip unknown keys. Failures are explicit.
 */
export function parseKnowledgeCustomFields(
  raw: string | null | undefined,
): KnowledgeCustomFieldsParseResult {
  if (raw == null) {
    return { ok: true, value: {} };
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: {} };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, kind: "invalidJson" };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, kind: "rootNotObject" };
  }

  return { ok: true, value: { ...(parsed as Record<string, unknown>) } };
}

/**
 * Merge entry custom field form values onto a loaded baseline.
 * Only schemaKeys are updated/removed; orphans outside schemaKeys stay.
 */
export function mergeKnowledgeCustomFields(
  baseline: Record<string, unknown>,
  schemaKeys: readonly string[],
  formValues: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...baseline };

  for (const key of schemaKeys) {
    if (
      !Object.prototype.hasOwnProperty.call(formValues, key) ||
      formValues[key] === undefined
    ) {
      delete next[key];
      continue;
    }
    next[key] = formValues[key];
  }

  return next;
}

function requiredTrimmedString(
  object: Record<string, unknown>,
  property: string,
): { ok: true; value: string } | { ok: false; kind: KnowledgeSchemaFailureKind } {
  if (!Object.prototype.hasOwnProperty.call(object, property)) {
    return { ok: false, kind: "fieldMissingProperty" };
  }

  const value = object[property];
  if (typeof value !== "string") {
    return { ok: false, kind: "fieldPropertyNotString" };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, kind: "fieldPropertyEmpty" };
  }

  return { ok: true, value: trimmed };
}
