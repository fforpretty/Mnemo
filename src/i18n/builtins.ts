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
