import { useCallback, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import {
  TextEditContextMenu,
  type TextEditHistoryControls,
} from "../../components/TextEditContextMenu";
import { knowledgeFieldDisplayLabel, useT } from "../../i18n";
import { isImeCompositionKeyEvent } from "../workspaceSaveShortcut";
import {
  formatCustomFieldsBlockReason,
  type CustomFieldsBlockReason,
} from "./knowledgeSchemaMessages";
import type { RelationshipDirection } from "../../types/relationship";
import type { RelationshipSuggestionView } from "../../types/relationshipSuggestion";
import type { Tag } from "../../types/tag";
import {
  applyCustomFieldDraftValue,
  booleanDraftToChecked,
  numberDraftToInputValue,
  numberInputToDraftValue,
  shouldShowCustomFieldsPanel,
  textDraftToInputValue,
  textInputToDraftValue,
} from "./knowledgeEntryCustomFieldInputs";
import type { KnowledgeField } from "./knowledgeSchema";
import {
  counterpartEntryId,
  counterpartEntryName,
  displayRelationshipDescription,
  groupRelationshipRows,
  localizeRelationshipType,
  rowsFromDisplayItem,
  type RelationshipDisplayItem,
  type RelationshipRow,
} from "./relationshipDisplay";

const SECTION_OPEN_KEY = "opalus.knowledge.entry-sections.v1";

type EntrySectionId = "body" | "fields" | "tags" | "relationships";

type SectionOpenState = Record<EntrySectionId, boolean>;

const DEFAULT_SECTION_OPEN: SectionOpenState = {
  body: true,
  fields: true,
  tags: false,
  relationships: true,
};

function readSectionOpen(): SectionOpenState {
  try {
    const raw = localStorage.getItem(SECTION_OPEN_KEY);
    if (!raw) {
      return { ...DEFAULT_SECTION_OPEN };
    }
    const parsed = JSON.parse(raw) as Partial<SectionOpenState>;
    return {
      body:
        typeof parsed.body === "boolean"
          ? parsed.body
          : DEFAULT_SECTION_OPEN.body,
      fields:
        typeof parsed.fields === "boolean"
          ? parsed.fields
          : DEFAULT_SECTION_OPEN.fields,
      tags:
        typeof parsed.tags === "boolean"
          ? parsed.tags
          : DEFAULT_SECTION_OPEN.tags,
      relationships:
        typeof parsed.relationships === "boolean"
          ? parsed.relationships
          : DEFAULT_SECTION_OPEN.relationships,
    };
  } catch {
    return { ...DEFAULT_SECTION_OPEN };
  }
}

function persistSectionOpen(next: SectionOpenState): void {
  try {
    localStorage.setItem(SECTION_OPEN_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota / private-mode failures.
  }
}

/** Keep list-card summary in sync after the dedicated summary field was removed. */
function summaryPreviewFromContent(content: string): string {
  const trimmed = content.trim().replace(/\s+/g, " ");
  if (!trimmed) {
    return "";
  }
  return trimmed.length > 120 ? `${trimmed.slice(0, 120)}…` : trimmed;
}

export type KnowledgeEntryDraft = {
  name: string;
  summary: string;
  content: string;
  /** Schema-managed custom field values only (orphans live in workspace baseline). */
  customFieldsDraft: Record<string, unknown>;
};

export type {
  ChapterRelationshipRow,
  EntryRelationshipRow,
  RelationshipRow,
} from "./relationshipDisplay";

type KnowledgeEntryDetailProps = {
  hasSelection: boolean;
  draft: KnowledgeEntryDraft | null;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** When set, Save is blocked so invalid schema/custom_fields JSON cannot be overwritten. */
  customFieldsBlockedReason: CustomFieldsBlockReason | null;
  /** Parsed schema fields for the entry’s type (empty when builtin / none / unsafe). */
  customFieldDefinitions: KnowledgeField[];
  /** True when the entry’s knowledge type is built-in (no custom-field panel). */
  entryTypeIsBuiltin: boolean;
  projectWritable: boolean;
  editorFrozen: boolean;
  entryTags: Tag[];
  availableTags: Tag[];
  entryTagsLoading: boolean;
  entryTagsError: string | null;
  entryTagBusy: boolean;
  relationshipRows: RelationshipRow[];
  relationshipsLoading: boolean;
  relationshipsError: string | null;
  relationshipBusy: boolean;
  suggestions: RelationshipSuggestionView[];
  suggestionsLoading: boolean;
  suggestionsError: string | null;
  suggestionBusy: boolean;
  /** Controlled-draft undo/redo (evaluated when the edit menu opens). */
  getEditHistory?: () => TextEditHistoryControls | null;
  onChange: (patch: Partial<KnowledgeEntryDraft>) => void;
  onSave: () => void;
  onDelete: () => void;
  onAttachTag: (tagId: string) => void;
  onDetachTag: (tagId: string) => void;
  onAddEntryRelationship: () => void;
  onAddChapterRelationship: () => void;
  onEditRelationship: (rows: RelationshipRow[]) => void;
  onDeleteRelationship: (rows: RelationshipRow[]) => void;
  onOpenEntry: (entryId: string) => void;
  onAcceptSuggestion: (id: string) => void;
  onDismissSuggestion: (id: string) => void;
};

function directionLabelForRow(
  direction: RelationshipDirection,
  translate: ReturnType<typeof useT>,
): string {
  return direction === "outgoing"
    ? translate("knowledge.relationships.outgoing")
    : translate("knowledge.relationships.incoming");
}

function displayTitleForItem(item: RelationshipDisplayItem): string {
  if (item.mode === "mutual") {
    return counterpartEntryName(item.outgoing);
  }
  if (item.row.kind === "entry") {
    return counterpartEntryName(item.row);
  }
  return item.row.relationship.chapter.title;
}

/** Entry id to open when the relationship title is an entry name; null for chapters. */
function displayEntryIdForItem(item: RelationshipDisplayItem): string | null {
  if (item.mode === "mutual") {
    return counterpartEntryId(item.outgoing);
  }
  if (item.row.kind === "entry") {
    return counterpartEntryId(item.row);
  }
  return null;
}

function displayKindForItem(
  item: RelationshipDisplayItem,
  translate: ReturnType<typeof useT>,
): string {
  if (item.mode === "mutual" || item.row.kind === "entry") {
    return translate("knowledge.relationships.kind.entry");
  }
  return translate("knowledge.relationships.kind.chapter");
}

function displayDirectionForItem(
  item: RelationshipDisplayItem,
  translate: ReturnType<typeof useT>,
): string {
  if (item.mode === "mutual") {
    return translate("knowledge.relationships.mutual");
  }
  return directionLabelForRow(item.row.relationship.direction, translate);
}

function displayTypeForItem(
  item: RelationshipDisplayItem,
  translate: ReturnType<typeof useT>,
): string {
  if (item.mode === "single") {
    return localizeRelationshipType(
      item.row.relationship.relationship_type,
      translate,
    );
  }
  const outType = localizeRelationshipType(
    item.outgoing.relationship.relationship_type,
    translate,
  );
  const inType = localizeRelationshipType(
    item.incoming.relationship.relationship_type,
    translate,
  );
  if (outType === inType) {
    return outType;
  }
  return translate("knowledge.relationships.typePair", {
    outgoing: outType,
    incoming: inType,
  });
}

function displayDescriptionForItem(
  item: RelationshipDisplayItem,
  translate: ReturnType<typeof useT>,
): string | null {
  if (item.mode === "single") {
    return displayRelationshipDescription(
      item.row.relationship.description,
      translate,
    );
  }
  const outDesc = displayRelationshipDescription(
    item.outgoing.relationship.description,
    translate,
  );
  const inDesc = displayRelationshipDescription(
    item.incoming.relationship.description,
    translate,
  );
  if (outDesc && inDesc && outDesc !== inDesc) {
    return `${outDesc} · ${inDesc}`;
  }
  return outDesc ?? inDesc;
}

function suggestionCounterpartLabel(
  suggestion: RelationshipSuggestionView,
  entryLabel: string,
  chapterLabel: string,
): { label: string; kindLabel: string } {
  if (suggestion.counterpart_kind === "chapter" && suggestion.counterpart_chapter) {
    return {
      label: suggestion.counterpart_chapter.title,
      kindLabel: chapterLabel,
    };
  }
  if (suggestion.counterpart_entry) {
    return {
      label: suggestion.counterpart_entry.name,
      kindLabel: entryLabel,
    };
  }
  return { label: "—", kindLabel: entryLabel };
}

function formatSuggestionReason(
  suggestion: RelationshipSuggestionView,
  translate: ReturnType<typeof useT>,
): string {
  const params = suggestion.reason_params ?? {};
  const asStr = (key: string) =>
    params[key] == null ? "" : String(params[key]);
  switch (suggestion.reason_code) {
    case "chapter_mentions_name":
      return translate("knowledge.suggestions.reason.chapterMentionsName", {
        name: asStr("name"),
        chapter_title: asStr("chapter_title"),
      });
    case "other_mentions_name":
      return translate("knowledge.suggestions.reason.otherMentionsName", {
        name: asStr("name"),
        other_name: asStr("other_name"),
      });
    case "focus_mentions_name":
      return translate("knowledge.suggestions.reason.focusMentionsName", {
        name: asStr("name"),
      });
    case "same_type":
      return translate("knowledge.suggestions.reason.sameType", {
        other_name: asStr("other_name"),
      });
    case "shared_tags":
      return translate("knowledge.suggestions.reason.sharedTags", {
        other_name: asStr("other_name"),
        count: asStr("count"),
      });
    default:
      return translate("knowledge.suggestions.reason.fallback", {
        code: suggestion.reason_code,
      });
  }
}

export function KnowledgeEntryDetail({
  hasSelection,
  draft,
  dirty,
  loading,
  saving,
  error,
  customFieldsBlockedReason,
  customFieldDefinitions,
  entryTypeIsBuiltin,
  projectWritable,
  editorFrozen,
  entryTags,
  availableTags,
  entryTagsLoading,
  entryTagsError,
  entryTagBusy,
  relationshipRows,
  relationshipsLoading,
  relationshipsError,
  relationshipBusy,
  suggestions,
  suggestionsLoading,
  suggestionsError,
  suggestionBusy,
  getEditHistory,
  onChange,
  onSave,
  onDelete,
  onAttachTag,
  onDetachTag,
  onAddEntryRelationship,
  onAddChapterRelationship,
  onEditRelationship,
  onDeleteRelationship,
  onOpenEntry,
  onAcceptSuggestion,
  onDismissSuggestion,
}: KnowledgeEntryDetailProps) {
  const t = useT();
  const customFieldsBlocked = customFieldsBlockedReason !== null;
  // Body fields stay editable for viewing/copy; Save is blocked until JSON is safe.
  const fieldsLocked = !projectWritable || editorFrozen || saving;
  const saveLocked = fieldsLocked || customFieldsBlocked;
  const customFieldsLocked = fieldsLocked || customFieldsBlocked;
  const tagsLocked = !projectWritable || editorFrozen || entryTagBusy;
  const relationshipsLocked =
    !projectWritable || editorFrozen || relationshipBusy;
  const showCustomFields = shouldShowCustomFieldsPanel(customFieldDefinitions, {
    customFieldsBlocked,
    typeIsBuiltin: entryTypeIsBuiltin,
  });
  const [sectionOpen, setSectionOpen] = useState<SectionOpenState>(() =>
    readSectionOpen(),
  );

  const toggleSection = useCallback((id: EntrySectionId) => {
    setSectionOpen((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      persistSectionOpen(next);
      return next;
    });
  }, []);

  function patchCustomField(key: string, value: unknown) {
    if (!draft) {
      return;
    }
    onChange({
      customFieldsDraft: applyCustomFieldDraftValue(
        draft.customFieldsDraft,
        key,
        value,
      ),
    });
  }

  return (
    <section
      className="panel panel--detail"
      aria-label={t("knowledge.workspace.aria.detail")}
    >
      <div className="rail-toolbar editor-header">
        <div className="rail-toolbar__lead">
          <h3 className="editor-title">
            {hasSelection
              ? draft?.name || t("knowledge.entries.detail")
              : t("knowledge.entries.detail")}
          </h3>
          {hasSelection ? (
            <span className="rail-meta">
              {dirty
                ? t("knowledge.entries.unsaved")
                : t("knowledge.entries.saved")}
            </span>
          ) : null}
        </div>
        {hasSelection ? (
          <div className="editor-header__actions">
            <button
              type="button"
              className={dirty ? "button--primary" : "button--secondary"}
              disabled={saveLocked || !dirty}
              onClick={onSave}
            >
              {saving ? t("common.saving") : t("common.save")}
            </button>
            <button
              type="button"
              className="button--danger"
              disabled={fieldsLocked}
              onClick={onDelete}
            >
              {t("common.delete")}
            </button>
          </div>
        ) : null}
      </div>

      {!projectWritable && hasSelection ? (
        <p className="status">{t("knowledge.workspace.archivedNotice")}</p>
      ) : null}
      {loading ? (
        <p className="status">{t("knowledge.entries.loadingOne")}</p>
      ) : null}
      {error ? <p className="status status--error">{error}</p> : null}
      {customFieldsBlockedReason ? (
        <p className="status status--error">
          {t("knowledge.entries.customFieldsBlocked", {
            reason: formatCustomFieldsBlockReason(customFieldsBlockedReason),
          })}
        </p>
      ) : null}

      {!hasSelection && !loading ? (
        <EmptyState
          title={t("knowledge.entries.nothing.title")}
          description={t("knowledge.entries.nothing.description")}
        />
      ) : null}

      {hasSelection && draft && !loading ? (
        <div className="knowledge-entry-detail knowledge-entry-detail--sections">
          <TextEditContextMenu
            forceReadOnly={fieldsLocked}
            getHistory={getEditHistory}
          >
            {({ onContextMenu }) => (
              <div
                className="knowledge-entry-detail__stack"
                onContextMenu={onContextMenu}
                onKeyDown={(event) => {
                  if (fieldsLocked || isImeCompositionKeyEvent(event as never)) {
                    return;
                  }
                  const mod = event.ctrlKey || event.metaKey;
                  if (!mod || event.altKey) {
                    return;
                  }
                  const history = getEditHistory?.();
                  if (!history) {
                    return;
                  }
                  const key = event.key.toLowerCase();
                  if (key === "z" && !event.shiftKey) {
                    event.preventDefault();
                    if (history.canUndo) {
                      history.undo();
                    }
                    return;
                  }
                  if (key === "y" || (key === "z" && event.shiftKey)) {
                    event.preventDefault();
                    if (history.canRedo) {
                      history.redo();
                    }
                  }
                }}
              >
                <div className="form-stack knowledge-entry-identity">
                  <label className="field">
                    <span>{t("common.name")}</span>
                    <input
                      value={draft.name}
                      disabled={fieldsLocked}
                      onChange={(event) =>
                        onChange({ name: event.target.value })
                      }
                    />
                  </label>
                </div>

                <section className="knowledge-entry-section">
                  <button
                    type="button"
                    className="knowledge-entry-section__toggle"
                    aria-expanded={sectionOpen.body}
                    onClick={() => toggleSection("body")}
                  >
                    <Icon
                      name={sectionOpen.body ? "chevronDown" : "chevronRight"}
                      size={14}
                    />
                    <span>{t("knowledge.entries.summary")}</span>
                  </button>
                  {sectionOpen.body ? (
                    <div className="knowledge-entry-section__body">
                      <label className="field knowledge-entry-body__content-field">
                        <span className="visually-hidden">
                          {t("knowledge.entries.summary")}
                        </span>
                        <textarea
                          className="knowledge-entry-detail__content"
                          value={draft.content}
                          disabled={fieldsLocked}
                          onChange={(event) => {
                            const content = event.target.value;
                            onChange({
                              content,
                              summary: summaryPreviewFromContent(content),
                            });
                          }}
                        />
                      </label>
                    </div>
                  ) : null}
                </section>

                {showCustomFields ? (
                  <section
                    className="knowledge-entry-section"
                    aria-label={
                      entryTypeIsBuiltin
                        ? t("knowledge.fields.entryFieldsAria")
                        : t("knowledge.fields.aria")
                    }
                  >
                    <button
                      type="button"
                      className="knowledge-entry-section__toggle"
                      aria-expanded={sectionOpen.fields}
                      onClick={() => toggleSection("fields")}
                    >
                      <Icon
                        name={
                          sectionOpen.fields ? "chevronDown" : "chevronRight"
                        }
                        size={14}
                      />
                      <span>
                        {entryTypeIsBuiltin
                          ? t("knowledge.fields.entryFields")
                          : t("knowledge.fields.title")}
                      </span>
                      <span className="knowledge-entry-section__meta">
                        {t("knowledge.section.fieldCount", {
                          count: customFieldDefinitions.length,
                        })}
                      </span>
                    </button>
                    {sectionOpen.fields ? (
                      <div className="form-stack knowledge-entry-section__body knowledge-entry-custom-fields__body">
                        {customFieldDefinitions.map((field) => {
                          const value = draft.customFieldsDraft[field.key];
                          const fieldLabel = knowledgeFieldDisplayLabel(field);
                          if (field.type === "textarea") {
                            return (
                              <label key={field.key} className="field">
                                <span>{fieldLabel}</span>
                                <textarea
                                  value={textDraftToInputValue(value)}
                                  disabled={customFieldsLocked}
                                  rows={3}
                                  onChange={(event) =>
                                    patchCustomField(
                                      field.key,
                                      textInputToDraftValue(event.target.value),
                                    )
                                  }
                                />
                              </label>
                            );
                          }
                          if (field.type === "number") {
                            return (
                              <label key={field.key} className="field">
                                <span>{fieldLabel}</span>
                                <input
                                  type="number"
                                  value={numberDraftToInputValue(value)}
                                  disabled={customFieldsLocked}
                                  onChange={(event) => {
                                    const next = numberInputToDraftValue(
                                      event.target.value,
                                    );
                                    if (next === null) {
                                      return;
                                    }
                                    patchCustomField(field.key, next);
                                  }}
                                />
                              </label>
                            );
                          }
                          if (field.type === "boolean") {
                            return (
                              <label
                                key={field.key}
                                className="field field--checkbox"
                              >
                                <span>{fieldLabel}</span>
                                <input
                                  type="checkbox"
                                  checked={booleanDraftToChecked(value)}
                                  disabled={customFieldsLocked}
                                  onChange={(event) =>
                                    patchCustomField(
                                      field.key,
                                      event.target.checked,
                                    )
                                  }
                                />
                              </label>
                            );
                          }
                          return (
                            <label key={field.key} className="field">
                              <span>{fieldLabel}</span>
                              <input
                                type="text"
                                value={textDraftToInputValue(value)}
                                disabled={customFieldsLocked}
                                onChange={(event) =>
                                  patchCustomField(
                                    field.key,
                                    textInputToDraftValue(event.target.value),
                                  )
                                }
                              />
                            </label>
                          );
                        })}
                      </div>
                    ) : null}
                  </section>
                ) : null}
              </div>
            )}
          </TextEditContextMenu>

          <section
            className="knowledge-entry-section"
            aria-label={t("knowledge.tags.onEntry.aria")}
          >
            <button
              type="button"
              className="knowledge-entry-section__toggle"
              aria-expanded={sectionOpen.tags}
              onClick={() => toggleSection("tags")}
            >
              <Icon
                name={sectionOpen.tags ? "chevronDown" : "chevronRight"}
                size={14}
              />
              <span>{t("knowledge.tags.title")}</span>
              <span className="knowledge-entry-section__meta">
                {t("knowledge.section.tagCount", { count: entryTags.length })}
              </span>
            </button>
            {sectionOpen.tags ? (
              <div className="knowledge-entry-section__body">
                {entryTagsLoading ? (
                  <p className="status">{t("knowledge.tags.loading")}</p>
                ) : null}
                {entryTagsError ? (
                  <p className="status status--error">{entryTagsError}</p>
                ) : null}
                {!entryTagsLoading && entryTags.length === 0 ? (
                  <p className="tree-empty">
                    {t("knowledge.tags.onEntry.empty")}
                  </p>
                ) : null}
                {!entryTagsLoading && entryTags.length > 0 ? (
                  <ul className="knowledge-entry-tags__chips">
                    {entryTags.map((tag) => (
                      <li key={tag.id} className="knowledge-entry-tags__chip">
                        <span>{tag.name}</span>
                        {projectWritable ? (
                          <button
                            type="button"
                            className="icon-button icon-button--sm"
                            title={t("knowledge.tags.remove", {
                              name: tag.name,
                            })}
                            aria-label={t("knowledge.tags.remove", {
                              name: tag.name,
                            })}
                            disabled={tagsLocked}
                            onClick={() => onDetachTag(tag.id)}
                          >
                            <Icon name="close" size={12} />
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {projectWritable ? (
                  <div className="knowledge-entry-tags__add">
                    <label className="field knowledge-entry-tags__add-field">
                      <span className="visually-hidden">
                        {t("knowledge.tags.add")}
                      </span>
                      <select
                        disabled={tagsLocked || availableTags.length === 0}
                        defaultValue=""
                        key={
                          entryTags.map((tag) => tag.id).join(",") || "empty"
                        }
                        onChange={(event) => {
                          const tagId = event.target.value;
                          if (!tagId) {
                            return;
                          }
                          onAttachTag(tagId);
                          event.target.value = "";
                        }}
                      >
                        <option value="" disabled>
                          {availableTags.length === 0
                            ? t("knowledge.tags.noMore")
                            : t("knowledge.tags.addPlaceholder")}
                        </option>
                        {availableTags.map((tag) => (
                          <option key={tag.id} value={tag.id}>
                            {tag.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          <section
            className="knowledge-entry-section"
            aria-label={t("knowledge.relationships.aria")}
          >
            <button
              type="button"
              className="knowledge-entry-section__toggle"
              aria-expanded={sectionOpen.relationships}
              onClick={() => toggleSection("relationships")}
            >
              <Icon
                name={
                  sectionOpen.relationships ? "chevronDown" : "chevronRight"
                }
                size={14}
              />
              <span>{t("knowledge.relationships.title")}</span>
              <span className="knowledge-entry-section__meta">
                {t("knowledge.section.relationshipCount", {
                  count: relationshipRows.length,
                })}
              </span>
            </button>
            {sectionOpen.relationships ? (
              <div className="knowledge-entry-section__body">
                {relationshipsLoading ? (
                  <p className="status">
                    {t("knowledge.relationships.loading")}
                  </p>
                ) : null}
                {relationshipsError ? (
                  <p className="status status--error">{relationshipsError}</p>
                ) : null}
                {!relationshipsLoading && relationshipRows.length === 0 ? (
                  <p className="tree-empty">
                    {t("knowledge.relationships.empty")}
                  </p>
                ) : null}
                {!relationshipsLoading && relationshipRows.length > 0 ? (
                  <ul className="knowledge-entry-relationships__list">
                    {groupRelationshipRows(relationshipRows).map((item) => {
                      const title = displayTitleForItem(item);
                      const entryId = displayEntryIdForItem(item);
                      const kindLabel = displayKindForItem(item, t);
                      const direction = displayDirectionForItem(item, t);
                      const typeLabel = displayTypeForItem(item, t);
                      const description = displayDescriptionForItem(item, t);
                      const rows = rowsFromDisplayItem(item);
                      return (
                        <li
                          key={item.key}
                          className="knowledge-entry-relationships__row"
                        >
                          <div className="knowledge-entry-relationships__main">
                            <p className="knowledge-entry-relationships__title">
                              <span className="knowledge-entry-relationships__kind">
                                {kindLabel}
                              </span>
                              {entryId ? (
                                <button
                                  type="button"
                                  className="knowledge-entry-relationships__counterpart linkish"
                                  onClick={() => onOpenEntry(entryId)}
                                >
                                  {title}
                                </button>
                              ) : (
                                title
                              )}
                            </p>
                            <p className="knowledge-entry-relationships__meta">
                              <span>{direction}</span>
                              <span aria-hidden="true">·</span>
                              <span>{typeLabel}</span>
                            </p>
                            {description ? (
                              <p className="knowledge-entry-relationships__description">
                                {description}
                              </p>
                            ) : null}
                          </div>
                          {projectWritable ? (
                            <div className="knowledge-entry-relationships__actions">
                              <button
                                type="button"
                                disabled={relationshipsLocked}
                                onClick={() => onEditRelationship(rows)}
                              >
                                {t("common.edit")}
                              </button>
                              <button
                                type="button"
                                disabled={relationshipsLocked}
                                onClick={() => onDeleteRelationship(rows)}
                              >
                                {t("common.delete")}
                              </button>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {projectWritable ? (
                  <div className="knowledge-entry-relationships__add">
                    <button
                      type="button"
                      className="button--secondary"
                      disabled={relationshipsLocked}
                      onClick={onAddEntryRelationship}
                    >
                      {t("knowledge.relationships.addEntry")}
                    </button>
                    <button
                      type="button"
                      className="button--secondary"
                      disabled={relationshipsLocked}
                      onClick={onAddChapterRelationship}
                    >
                      {t("knowledge.relationships.addChapter")}
                    </button>
                  </div>
                ) : null}

                <div
                  className="knowledge-entry-suggestions"
                  aria-label={t("knowledge.suggestions.aria")}
                >
                  <div className="knowledge-entry-relationships__header">
                    <span className="field__label">
                      {t("knowledge.suggestions.title")}
                    </span>
                  </div>
                  {suggestionsLoading ? (
                    <p className="status">
                      {t("knowledge.suggestions.loading")}
                    </p>
                  ) : null}
                  {suggestionsError ? (
                    <p className="status status--error">{suggestionsError}</p>
                  ) : null}
                  {!suggestionsLoading && suggestions.length === 0 ? (
                    <p className="tree-empty">
                      {t("knowledge.suggestions.empty")}
                    </p>
                  ) : null}
                  {!suggestionsLoading && suggestions.length > 0 ? (
                    <ul className="knowledge-entry-suggestions__list">
                      {suggestions.map((suggestion) => {
                        const counterpart = suggestionCounterpartLabel(
                          suggestion,
                          t("knowledge.suggestions.kind.entry"),
                          t("knowledge.suggestions.kind.chapter"),
                        );
                        return (
                          <li
                            key={suggestion.id}
                            className="knowledge-entry-suggestions__row"
                          >
                            <div className="knowledge-entry-suggestions__main">
                              <p className="knowledge-entry-suggestions__title">
                                <span className="knowledge-entry-suggestions__kind">
                                  {counterpart.kindLabel}
                                </span>
                                {counterpart.label}
                              </p>
                              <p className="knowledge-entry-suggestions__reason">
                                {formatSuggestionReason(suggestion, t)}
                              </p>
                              <p className="knowledge-entry-suggestions__type">
                                {localizeRelationshipType(
                                  suggestion.suggested_type,
                                  t,
                                )}
                              </p>
                            </div>
                            {projectWritable ? (
                              <div className="knowledge-entry-suggestions__actions">
                                <button
                                  type="button"
                                  className="button--secondary"
                                  disabled={
                                    relationshipsLocked || suggestionBusy
                                  }
                                  onClick={() =>
                                    onAcceptSuggestion(suggestion.id)
                                  }
                                >
                                  {t("knowledge.suggestions.accept")}
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    relationshipsLocked || suggestionBusy
                                  }
                                  onClick={() =>
                                    onDismissSuggestion(suggestion.id)
                                  }
                                >
                                  {t("knowledge.suggestions.dismiss")}
                                </button>
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}
