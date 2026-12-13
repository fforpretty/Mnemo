import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { PageHeader } from "../../components/PageHeader";
import { useT } from "../../i18n";
import {
  formatCustomFieldsBlockReason,
  type CustomFieldsBlockReason,
} from "./knowledgeSchemaMessages";
import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
  RelationshipDirection,
} from "../../types/relationship";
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

export type KnowledgeEntryDraft = {
  name: string;
  summary: string;
  content: string;
  /** Schema-managed custom field values only (orphans live in workspace baseline). */
  customFieldsDraft: Record<string, unknown>;
};

export type EntryRelationshipRow = {
  kind: "entry";
  relationship: EntryRelationshipView;
};

export type ChapterRelationshipRow = {
  kind: "chapter";
  relationship: ChapterEntryRelationshipView;
};

export type RelationshipRow = EntryRelationshipRow | ChapterRelationshipRow;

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
  onChange: (patch: Partial<KnowledgeEntryDraft>) => void;
  onSave: () => void;
  onDelete: () => void;
  onAttachTag: (tagId: string) => void;
  onDetachTag: (tagId: string) => void;
  onAddEntryRelationship: () => void;
  onAddChapterRelationship: () => void;
  onEditRelationship: (row: RelationshipRow) => void;
  onDeleteRelationship: (row: RelationshipRow) => void;
};

function directionLabel(
  direction: RelationshipDirection,
  outgoing: string,
  incoming: string,
): string {
  return direction === "outgoing" ? outgoing : incoming;
}

function counterpartForRow(
  row: RelationshipRow,
  entryLabel: string,
  chapterLabel: string,
): {
  label: string;
  kindLabel: string;
} {
  if (row.kind === "entry") {
    const rel = row.relationship;
    const other =
      rel.direction === "outgoing" ? rel.target_entry : rel.source_entry;
    return { label: other.name, kindLabel: entryLabel };
  }
  return {
    label: row.relationship.chapter.title,
    kindLabel: chapterLabel,
  };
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
  onChange,
  onSave,
  onDelete,
  onAttachTag,
  onDetachTag,
  onAddEntryRelationship,
  onAddChapterRelationship,
  onEditRelationship,
  onDeleteRelationship,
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
      <div className="panel-toolbar">
        <PageHeader
          title={t("knowledge.entries.detail")}
          description={
            hasSelection
              ? dirty
                ? t("knowledge.entries.unsaved")
                : t("knowledge.entries.saved")
              : undefined
          }
        />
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
        <div className="form-stack knowledge-entry-detail">
          <label className="field">
            <span>{t("common.name")}</span>
            <input
              value={draft.name}
              disabled={fieldsLocked}
              onChange={(event) => onChange({ name: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{t("knowledge.entries.summary")}</span>
            <input
              value={draft.summary}
              disabled={fieldsLocked}
              onChange={(event) => onChange({ summary: event.target.value })}
            />
          </label>

          <label className="field">
            <span>{t("knowledge.entries.content")}</span>
            <textarea
              className="knowledge-entry-detail__content"
              value={draft.content}
              disabled={fieldsLocked}
              rows={16}
              onChange={(event) => onChange({ content: event.target.value })}
            />
          </label>

          {showCustomFields ? (
            <div
              className="knowledge-entry-custom-fields"
              aria-label={t("knowledge.fields.aria")}
            >
              <div className="knowledge-entry-custom-fields__header">
                <span className="field__label">
                  {t("knowledge.fields.title")}
                </span>
              </div>
              <div className="form-stack knowledge-entry-custom-fields__body">
                {customFieldDefinitions.map((field) => {
                  const value = draft.customFieldsDraft[field.key];
                  if (field.type === "textarea") {
                    return (
                      <label key={field.key} className="field">
                        <span>{field.label}</span>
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
                        <span>{field.label}</span>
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
                        <span>{field.label}</span>
                        <input
                          type="checkbox"
                          checked={booleanDraftToChecked(value)}
                          disabled={customFieldsLocked}
                          onChange={(event) =>
                            patchCustomField(field.key, event.target.checked)
                          }
                        />
                      </label>
                    );
                  }
                  return (
                    <label key={field.key} className="field">
                      <span>{field.label}</span>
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
            </div>
          ) : null}

          <div
            className="knowledge-entry-tags"
            aria-label={t("knowledge.tags.onEntry.aria")}
          >
            <div className="knowledge-entry-tags__header">
              <span className="field__label">{t("knowledge.tags.title")}</span>
            </div>

            {entryTagsLoading ? (
              <p className="status">{t("knowledge.tags.loading")}</p>
            ) : null}
            {entryTagsError ? (
              <p className="status status--error">{entryTagsError}</p>
            ) : null}

            {!entryTagsLoading && entryTags.length === 0 ? (
              <p className="tree-empty">{t("knowledge.tags.onEntry.empty")}</p>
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
                        title={t("knowledge.tags.remove", { name: tag.name })}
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
                    key={entryTags.map((tag) => tag.id).join(",") || "empty"}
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

          <div
            className="knowledge-entry-relationships"
            aria-label={t("knowledge.relationships.aria")}
          >
            <div className="knowledge-entry-relationships__header">
              <span className="field__label">
                {t("knowledge.relationships.title")}
              </span>
            </div>

            {relationshipsLoading ? (
              <p className="status">{t("knowledge.relationships.loading")}</p>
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
                {relationshipRows.map((row) => {
                  const counterpart = counterpartForRow(
                    row,
                    t("knowledge.relationships.kind.entry"),
                    t("knowledge.relationships.kind.chapter"),
                  );
                  const rel = row.relationship;
                  return (
                    <li
                      key={`${row.kind}-${rel.id}`}
                      className="knowledge-entry-relationships__row"
                    >
                      <div className="knowledge-entry-relationships__meta">
                        <span className="knowledge-entry-relationships__direction">
                          {directionLabel(
                            rel.direction,
                            t("knowledge.relationships.outgoing"),
                            t("knowledge.relationships.incoming"),
                          )}
                        </span>
                        <span className="knowledge-entry-relationships__counterpart">
                          {counterpart.kindLabel}: {counterpart.label}
                        </span>
                        <span className="knowledge-entry-relationships__type">
                          {rel.relationship_type}
                        </span>
                        {rel.description ? (
                          <span className="knowledge-entry-relationships__description">
                            {rel.description}
                          </span>
                        ) : null}
                      </div>
                      {projectWritable ? (
                        <div className="knowledge-entry-relationships__actions">
                          <button
                            type="button"
                            disabled={relationshipsLocked}
                            onClick={() => onEditRelationship(row)}
                          >
                            {t("common.edit")}
                          </button>
                          <button
                            type="button"
                            disabled={relationshipsLocked}
                            onClick={() => onDeleteRelationship(row)}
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
          </div>
        </div>
      ) : null}
    </section>
  );
}
