import {
  parseKnowledgeSchema,
  serializeKnowledgeSchema,
  type KnowledgeField,
  type KnowledgeFieldType,
} from "./knowledgeSchema";

export type EditableKnowledgeField = {
  /** Stable React list key for this dialog session. */
  clientId: string;
  key: string;
  label: string;
  type: KnowledgeFieldType;
  /** True when the field came from an existing saved schema (key cannot change). */
  keyLocked: boolean;
};

let clientIdCounter = 0;

export function createEditableField(
  partial?: Partial<Pick<EditableKnowledgeField, "key" | "label" | "type">> & {
    keyLocked?: boolean;
  },
): EditableKnowledgeField {
  clientIdCounter += 1;
  return {
    clientId: `field-${clientIdCounter}`,
    key: partial?.key ?? "",
    label: partial?.label ?? "",
    type: partial?.type ?? "text",
    keyLocked: partial?.keyLocked ?? false,
  };
}

/**
 * Build editable drafts from a stored schema string.
 * Create mode should pass null and use an empty list instead.
 */
export function loadEditableFieldsFromSchema(
  schema: string,
):
  | { ok: true; fields: EditableKnowledgeField[] }
  | { ok: false; error: string } {
  const parsed = parseKnowledgeSchema(schema);
  if (!parsed.ok) {
    return parsed;
  }
  return {
    ok: true,
    fields: parsed.fields.map((field) =>
      createEditableField({
        key: field.key,
        label: field.label,
        type: field.type,
        keyLocked: true,
      }),
    ),
  };
}

export function validateEditableFields(
  fields: readonly EditableKnowledgeField[],
): string | null {
  const seen = new Set<string>();
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const key = field.key.trim();
    const label = field.label.trim();
    if (!key) {
      return `Field ${index + 1}: key is required.`;
    }
    if (!label) {
      return `Field ${index + 1}: label is required.`;
    }
    if (seen.has(key)) {
      return `Duplicate field key: ${key}`;
    }
    seen.add(key);
  }
  return null;
}

export function serializeEditableFields(
  fields: readonly EditableKnowledgeField[],
): { ok: true; schema: string } | { ok: false; error: string } {
  const validationError = validateEditableFields(fields);
  if (validationError) {
    return { ok: false, error: validationError };
  }
  const payload: KnowledgeField[] = fields.map((field) => ({
    key: field.key.trim(),
    label: field.label.trim(),
    type: field.type,
  }));
  const serialized = serializeKnowledgeSchema(payload);
  if (!serialized.ok) {
    return { ok: false, error: serialized.error };
  }
  return { ok: true, schema: serialized.json };
}

export function moveEditableField(
  fields: readonly EditableKnowledgeField[],
  index: number,
  direction: "up" | "down",
): EditableKnowledgeField[] {
  const next = [...fields];
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= next.length) {
    return next;
  }
  const tmp = next[index];
  next[index] = next[target];
  next[target] = tmp;
  return next;
}

/** Test helper to reset id counter between cases. */
export function resetEditableFieldClientIdsForTests(): void {
  clientIdCounter = 0;
}
