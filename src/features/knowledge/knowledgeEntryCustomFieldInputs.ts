import type { KnowledgeField } from "./knowledgeSchema";

/**
 * Convert text/textarea input into a draft value.
 * Empty / whitespace-only → unset (undefined).
 */
export function textInputToDraftValue(raw: string): string | undefined {
  return raw.trim() === "" ? undefined : raw;
}

/**
 * Convert number input into a draft value.
 * Empty → undefined. Invalid → null (caller must not write).
 * Valid finite numbers including 0 are kept.
 */
export function numberInputToDraftValue(raw: string): number | undefined | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

export function numberDraftToInputValue(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}

export function textDraftToInputValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function booleanDraftToChecked(value: unknown): boolean {
  return value === true;
}

/**
 * Immutable update of a single schema-managed key in customFieldsDraft.
 * `undefined` removes the key (unset). Nested values are assigned by reference
 * only when the caller supplies a new value object — never mutate in place.
 */
export function applyCustomFieldDraftValue(
  draft: Record<string, unknown>,
  key: string,
  value: unknown,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...draft };
  if (value === undefined) {
    delete next[key];
  } else {
    next[key] = value;
  }
  return next;
}

/** Whether the fields panel should render editable controls. */
export function shouldShowCustomFieldsPanel(
  fields: readonly KnowledgeField[],
  options: {
    customFieldsBlocked: boolean;
    /** Kept for call-site compatibility; builtins may show seeded schema fields. */
    typeIsBuiltin?: boolean;
  },
): boolean {
  if (options.customFieldsBlocked) {
    return false;
  }
  return fields.length > 0;
}
