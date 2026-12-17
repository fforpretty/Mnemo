export type { Locale } from "./types";
export { LOCALES, isLocale } from "./types";
export type { MessageKey } from "./catalog";
export { assertLocaleKeyParity, getCatalog } from "./catalog";
export { t } from "./t";
export type { TParams } from "./t";
export { interpolate } from "./interpolate";
export {
  LOCALE_STORAGE_KEY,
  detectSystemLocale,
  getLocale,
  readStoredLocale,
  resolveInitialLocale,
  setAndPersistLocale,
  setLocaleState,
  writeStoredLocale,
} from "./localeStore";
export {
  LocaleProvider,
  useLocale,
  useT,
  tCurrent,
} from "./LocaleProvider";
export type { LocaleProviderProps } from "./LocaleProvider";
export { genericErrorMessage, messageForKey } from "./errors/mapAppError";
export {
  BUILTIN_KNOWLEDGE_TYPE_IDS,
  BUILTIN_KNOWLEDGE_TYPE_ID_LIST,
  isBuiltinKnowledgeTypeId,
  knowledgeFieldDisplayLabel,
  knowledgeTypeDisplayName,
} from "./builtins";
