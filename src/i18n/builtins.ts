import type { MessageKey } from "./catalog";
import { getLocale } from "./localeStore";
import { t } from "./t";
import type { Locale } from "./types";

/**
 * Fixed UUIDs for built-in knowledge types (migration 0004 /
 * src-tauri/src/models/knowledge_type.rs). Display only — never rewrite DB `name`.
 */
export const BUILTIN_KNOWLEDGE_TYPE_IDS = {
  character: "11111111-1111-4111-8111-111111111101",
  location: "11111111-1111-4111-8111-111111111102",
  event: "11111111-1111-4111-8111-111111111103",
  object: "11111111-1111-4111-8111-111111111104",
  organization: "11111111-1111-4111-8111-111111111105",
  worldRule: "11111111-1111-4111-8111-111111111106",
} as const;

export const BUILTIN_KNOWLEDGE_TYPE_ID_LIST: readonly string[] = [
  BUILTIN_KNOWLEDGE_TYPE_IDS.character,
  BUILTIN_KNOWLEDGE_TYPE_IDS.location,
  BUILTIN_KNOWLEDGE_TYPE_IDS.event,
  BUILTIN_KNOWLEDGE_TYPE_IDS.object,
  BUILTIN_KNOWLEDGE_TYPE_IDS.organization,
  BUILTIN_KNOWLEDGE_TYPE_IDS.worldRule,
];

const BUILTIN_LABEL_KEYS: Record<string, MessageKey> = {
  [BUILTIN_KNOWLEDGE_TYPE_IDS.character]: "knowledge.builtin.character",
  [BUILTIN_KNOWLEDGE_TYPE_IDS.location]: "knowledge.builtin.location",
  [BUILTIN_KNOWLEDGE_TYPE_IDS.event]: "knowledge.builtin.event",
  [BUILTIN_KNOWLEDGE_TYPE_IDS.object]: "knowledge.builtin.object",
  [BUILTIN_KNOWLEDGE_TYPE_IDS.organization]: "knowledge.builtin.organization",
  [BUILTIN_KNOWLEDGE_TYPE_IDS.worldRule]: "knowledge.builtin.worldRule",
};

/** Stable schema keys seeded on built-ins (migration 0013) → localized labels. */
const BUILTIN_FIELD_LABEL_KEYS: Record<string, MessageKey> = {
  aliases: "knowledge.builtinField.aliases",
  age: "knowledge.builtinField.age",
  occupation: "knowledge.builtinField.occupation",
  affiliation: "knowledge.builtinField.affiliation",
  appearance: "knowledge.builtinField.appearance",
  personality: "knowledge.builtinField.personality",
  region: "knowledge.builtinField.region",
  climate: "knowledge.builtinField.climate",
  scale: "knowledge.builtinField.scale",
  landmarks: "knowledge.builtinField.landmarks",
  atmosphere: "knowledge.builtinField.atmosphere",
  when: "knowledge.builtinField.when",
  where: "knowledge.builtinField.where",
  participants: "knowledge.builtinField.participants",
  outcome: "knowledge.builtinField.outcome",
  ongoing: "knowledge.builtinField.ongoing",
  owner: "knowledge.builtinField.owner",
  origin: "knowledge.builtinField.origin",
  material: "knowledge.builtinField.material",
  powers: "knowledge.builtinField.powers",
  status: "knowledge.builtinField.status",
  leader: "knowledge.builtinField.leader",
  headquarters: "knowledge.builtinField.headquarters",
  purpose: "knowledge.builtinField.purpose",
  members_note: "knowledge.builtinField.membersNote",
  domain: "knowledge.builtinField.domain",
  severity: "knowledge.builtinField.severity",
  exceptions: "knowledge.builtinField.exceptions",
  consequences: "knowledge.builtinField.consequences",
  publicly_known: "knowledge.builtinField.publiclyKnown",
};

export function isBuiltinKnowledgeTypeId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(BUILTIN_LABEL_KEYS, id);
}

/**
 * Localized display label for a knowledge type.
 * Built-ins map by stable UUID only. Custom (and unknown) types return `name` unchanged.
 */
export function knowledgeTypeDisplayName(
  type: { id: string; name: string; is_builtin?: boolean },
  locale: Locale = getLocale(),
): string {
  const key = BUILTIN_LABEL_KEYS[type.id];
  if (key !== undefined) {
    return t(key, locale);
  }
  return type.name;
}

/**
 * Localized label for a schema field. Built-in seeded keys map by `key`;
 * custom (and unknown) fields return `label` unchanged.
 */
export function knowledgeFieldDisplayLabel(
  field: { key: string; label: string },
  locale: Locale = getLocale(),
): string {
  const messageKey = BUILTIN_FIELD_LABEL_KEYS[field.key];
  if (messageKey !== undefined) {
    return t(messageKey, locale);
  }
  return field.label;
}
