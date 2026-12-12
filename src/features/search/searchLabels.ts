import { getLocale, t, type Locale } from "../../i18n";
import type { SearchMatchedField } from "../../services/search";

export function searchKindLabel(
  kind: "chapter" | "knowledge_entry",
  locale: Locale = getLocale(),
): string {
  if (kind === "chapter") {
    return t("search.kind.chapter", locale);
  }
  return t("search.kind.knowledge", locale);
}

export function searchMatchedFieldLabel(
  field: string,
  locale: Locale = getLocale(),
): string {
  switch (field) {
    case "title":
      return t("search.field.title", locale);
    case "content":
      return t("search.field.content", locale);
    case "name":
      return t("search.field.name", locale);
    case "summary":
      return t("search.field.summary", locale);
    default:
      return field;
  }
}

export function formatSearchMatchedFields(
  fields: readonly SearchMatchedField[] | readonly string[],
  locale: Locale = getLocale(),
): string {
  return fields.map((field) => searchMatchedFieldLabel(field, locale)).join(", ");
}
