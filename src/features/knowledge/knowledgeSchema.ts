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

export type KnowledgeSchemaParseResult =
  | { ok: true; fields: KnowledgeField[] }
  | { ok: false; error: string };

export type KnowledgeCustomFieldsParseResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string };

export type KnowledgeSchemaSerializeResult =
  | { ok: true; json: string }
  | { ok: false; error: string };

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
    return { ok: false, error: "knowledge type schema is not valid JSON" };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "knowledge type schema root must be a JSON object",
    };
  }

  const object = parsed as Record<string, unknown>;
  const keys = Object.keys(object);

  if (keys.length === 0) {
    // Historical empty schema.
    return { ok: true, fields: [] };
  }

  if (!Object.prototype.hasOwnProperty.call(object, "fields")) {
    return {
      ok: false,
      error: "knowledge type schema must include a fields array",
    };
  }

  for (const key of keys) {
    if (key !== "fields") {
      return {
        ok: false,
        error: `knowledge type schema has unsupported property: ${key}`,
      };
    }
  }

  const fieldsRaw = object.fields;
  if (!Array.isArray(fieldsRaw)) {
    return {
      ok: false,
      error: "knowledge type schema fields must be an array",
    };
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
      return {
        ok: false,
        error: `knowledge type schema fields[${index}] must be a JSON object`,
      };
    }

    const record = field as Record<string, unknown>;
    const keyResult = requiredTrimmedString(record, "key", index);
    if (!keyResult.ok) {
      return keyResult;
    }
    const labelResult = requiredTrimmedString(record, "label", index);
    if (!labelResult.ok) {
      return labelResult;
    }
    const typeResult = requiredTrimmedString(record, "type", index);
    if (!typeResult.ok) {
      return typeResult;
    }

    if (!isKnowledgeFieldType(typeResult.value)) {
      return {
        ok: false,
        error: `knowledge type schema fields[${index}] has unsupported type: ${typeResult.value}`,
      };
    }

    if (seenKeys.has(keyResult.value)) {
      return {
        ok: false,
        error: `knowledge type schema has duplicate field key: ${keyResult.value}`,
      };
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
      return {
        ok: false,
        error: `knowledge type schema fields[${index}] key must be non-empty`,
      };
    }
    if (!label) {
      return {
        ok: false,
        error: `knowledge type schema fields[${index}] label must be non-empty`,
      };
    }
    if (!isKnowledgeFieldType(type)) {
      return {
        ok: false,
        error: `knowledge type schema fields[${index}] has unsupported type: ${String(type)}`,
      };
    }
    if (seenKeys.has(key)) {
      return {
        ok: false,
        error: `knowledge type schema has duplicate field key: ${key}`,
      };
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
    return {
      ok: false,
      error: "knowledge entry custom_fields is not valid JSON",
    };
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "knowledge entry custom_fields root must be a JSON object",
    };
  }

  // Shallow copy so callers cannot mutate the conceptual "parsed store"
  // by accident through the same reference as a frozen constant — values
  // (including nested objects) are preserved by reference as in JSON.parse.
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
  index: number,
): { ok: true; value: string } | { ok: false; error: string } {
  if (!Object.prototype.hasOwnProperty.call(object, property)) {
    return {
      ok: false,
      error: `knowledge type schema fields[${index}] missing ${property}`,
    };
  }

  const value = object[property];
  if (typeof value !== "string") {
    return {
      ok: false,
      error: `knowledge type schema fields[${index}] ${property} must be a string`,
    };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: `knowledge type schema fields[${index}] ${property} must be non-empty`,
    };
  }

  return { ok: true, value: trimmed };
}
