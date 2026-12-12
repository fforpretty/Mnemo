import { getLocale, t, type Locale } from "../../i18n";
import {
  parseKnowledgeSchema,
  serializeKnowledgeSchema,
  type KnowledgeField,
  type KnowledgeFieldType,
  type KnowledgeSchemaFailureKind,
} from "./knowledgeSchema";
import { formatKnowledgeSchemaFailure } from "./knowledgeSchemaMessages";

export type EditableKnowledgeField = {
  /** Stable React list key for this dialog session. */
  clientId: string;
  key: string;
  label: string;
  type: KnowledgeFieldType;
  /** True when the field came from an existing saved schema (key cannot change). */
  keyLocked: boolean;
};

export type FieldValidationIssue =
  | { kind: "keyRequired"; index: number }
  | { kind: "labelRequired"; index: number }
  | { kind: "duplicateKey"; key: string };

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
  | { ok: false; kind: KnowledgeSchemaFailureKind } {
  const parsed = parseKnowledgeSchema(schema);
  if (!parsed.ok) {
    return { ok: false, kind: parsed.kind };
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
): FieldValidationIssue | null {
  const seen = new Set<string>();
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const key = field.key.trim();
    const label = field.label.trim();
    if (!key) {
      return { kind: "keyRequired", index: index + 1 };
    }
    if (!label) {
      return { kind: "labelRequired", index: index + 1 };
    }
    if (seen.has(key)) {
      return { kind: "duplicateKey", key };
    }
    seen.add(key);
  }
  return null;
}

export function formatFieldValidationIssue(
  issue: FieldValidationIssue,
  locale: Locale = getLocale(),
): string {
  switch (issue.kind) {
    case "keyRequired":
      return t("knowledge.fields.keyRequired", locale, { index: issue.index });
    case "labelRequired":
      return t("knowledge.fields.labelRequired", locale, {
        index: issue.index,
      });
    case "duplicateKey":
      return t("knowledge.fields.duplicateKey", locale, { key: issue.key });
  }
}

export type SerializeEditableFieldsResult =
  | { ok: true; schema: string }
  | { ok: false; fieldIssue: FieldValidationIssue }
  | { ok: false; schemaKind: KnowledgeSchemaFailureKind };

export function serializeEditableFields(
  fields: readonly EditableKnowledgeField[],
): SerializeEditableFieldsResult {
  const issue = validateEditableFields(fields);
  if (issue) {
    return { ok: false, fieldIssue: issue };
  }
  const payload: KnowledgeField[] = fields.map((field) => ({
    key: field.key.trim(),
    label: field.label.trim(),
    type: field.type,
  }));
  const serialized = serializeKnowledgeSchema(payload);
  if (!serialized.ok) {
    return { ok: false, schemaKind: serialized.kind };
  }
  return { ok: true, schema: serialized.json };
}

/** Format serializeEditableFields failure using the current locale. */
export function formatSerializeEditableFieldsError(
  result: Exclude<SerializeEditableFieldsResult, { ok: true }>,
  locale: Locale = getLocale(),
): string {
  if ("fieldIssue" in result) {
    return formatFieldValidationIssue(result.fieldIssue, locale);
  }
  return formatKnowledgeSchemaFailure(result.schemaKind, locale);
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
