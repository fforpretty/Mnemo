import { getLocale, t, type Locale, type MessageKey } from "../../i18n";
import type {
  KnowledgeCustomFieldsFailureKind,
  KnowledgeSchemaFailureKind,
} from "./knowledgeSchema";

const SCHEMA_KIND_KEYS: Record<KnowledgeSchemaFailureKind, MessageKey> = {
  invalidJson: "knowledge.schema.invalidJson",
  rootNotObject: "knowledge.schema.rootNotObject",
  missingFields: "knowledge.schema.missingFields",
  unsupportedProperty: "knowledge.schema.unsupportedProperty",
  fieldsNotArray: "knowledge.schema.fieldsNotArray",
  fieldNotObject: "knowledge.schema.fieldNotObject",
  fieldMissingProperty: "knowledge.schema.fieldMissingProperty",
  fieldPropertyNotString: "knowledge.schema.fieldPropertyNotString",
  fieldPropertyEmpty: "knowledge.schema.fieldPropertyEmpty",
  unsupportedType: "knowledge.schema.unsupportedType",
  duplicateKey: "knowledge.schema.duplicateKey",
  keyEmpty: "knowledge.schema.keyEmpty",
  labelEmpty: "knowledge.schema.labelEmpty",
};

const CUSTOM_FIELDS_KIND_KEYS: Record<
  KnowledgeCustomFieldsFailureKind,
  MessageKey
> = {
  invalidJson: "knowledge.customFields.invalidJson",
  rootNotObject: "knowledge.customFields.rootNotObject",
};

export type CustomFieldsBlockReason =
  | { kind: "typeNotFound" }
  | { kind: "invalidSchema"; schemaKind: KnowledgeSchemaFailureKind }
  | {
      kind: "invalidCustomFields";
      fieldsKind: KnowledgeCustomFieldsFailureKind;
    };

export function formatKnowledgeSchemaFailure(
  kind: KnowledgeSchemaFailureKind,
  locale: Locale = getLocale(),
): string {
  return t(SCHEMA_KIND_KEYS[kind] ?? "knowledge.schema.generic", locale);
}

export function formatKnowledgeCustomFieldsFailure(
  kind: KnowledgeCustomFieldsFailureKind,
  locale: Locale = getLocale(),
): string {
  return t(
    CUSTOM_FIELDS_KIND_KEYS[kind] ?? "knowledge.customFields.generic",
    locale,
  );
}

export function formatCustomFieldsBlockReason(
  reason: CustomFieldsBlockReason,
  locale: Locale = getLocale(),
): string {
  switch (reason.kind) {
    case "typeNotFound":
      return t("knowledge.entries.customFields.typeNotFound", locale);
    case "invalidSchema":
      return t("knowledge.entries.customFields.invalidSchema", locale, {
        reason: formatKnowledgeSchemaFailure(reason.schemaKind, locale),
      });
    case "invalidCustomFields":
      return t("knowledge.entries.customFields.invalidData", locale, {
        reason: formatKnowledgeCustomFieldsFailure(reason.fieldsKind, locale),
      });
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}
