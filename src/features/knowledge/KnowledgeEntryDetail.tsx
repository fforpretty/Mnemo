import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
  RelationshipDirection,
} from "../../types/relationship";
import type { Tag } from "../../types/tag";

export type KnowledgeEntryDraft = {
  name: string;
  summary: string;
  content: string;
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

function directionLabel(direction: RelationshipDirection): string {
  return direction === "outgoing" ? "Outgoing" : "Incoming";
}

function counterpartForRow(row: RelationshipRow): {
  label: string;
  kindLabel: string;
} {
  if (row.kind === "entry") {
    const rel = row.relationship;
    const other =
      rel.direction === "outgoing" ? rel.target_entry : rel.source_entry;
    return { label: other.name, kindLabel: "Entry" };
  }
  return {
    label: row.relationship.chapter.title,
    kindLabel: "Chapter",
  };
}

export function KnowledgeEntryDetail({
  hasSelection,
  draft,
  dirty,
  loading,
  saving,
  error,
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
  const locked = !projectWritable || editorFrozen || saving;
  const tagsLocked = !projectWritable || editorFrozen || entryTagBusy;
  const relationshipsLocked =
    !projectWritable || editorFrozen || relationshipBusy;

  return (
    <section className="panel panel--detail" aria-label="Entry detail">
      <div className="panel-toolbar">
        <PageHeader
          title={draft?.name || "Detail"}
          description={
            !hasSelection
              ? "Select an entry to inspect and edit."
              : dirty
                ? "Unsaved changes"
                : "Saved in SQLite"
          }
        />
        {hasSelection ? (
          <div className="editor-header__actions">
            <button
              type="button"
              disabled={locked || !dirty}
              onClick={onSave}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" disabled={locked} onClick={onDelete}>
              Delete
            </button>
          </div>
        ) : null}
      </div>

      {!projectWritable && hasSelection ? (
        <p className="status">This project is archived. Editing is disabled.</p>
      ) : null}
      {loading ? <p className="status">Loading entry…</p> : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!hasSelection && !loading ? (
        <EmptyState
          title="Nothing selected"
          description="Select an entry to inspect summary and Markdown content."
        />
      ) : null}

      {hasSelection && draft && !loading ? (
        <div className="form-stack knowledge-entry-detail">
          <label className="field">
            <span>Name</span>
            <input
              value={draft.name}
              disabled={locked}
              onChange={(event) => onChange({ name: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Summary</span>
            <input
              value={draft.summary}
              disabled={locked}
              onChange={(event) => onChange({ summary: event.target.value })}
            />
          </label>

          <div className="knowledge-entry-tags" aria-label="Entry tags">
            <div className="knowledge-entry-tags__header">
              <span className="field__label">Tags</span>
            </div>

            {entryTagsLoading ? (
              <p className="status">Loading tags…</p>
            ) : null}
            {entryTagsError ? (
              <p className="status status--error">{entryTagsError}</p>
            ) : null}

            {!entryTagsLoading && entryTags.length === 0 ? (
              <p className="tree-empty">No tags on this entry.</p>
            ) : null}

            {!entryTagsLoading && entryTags.length > 0 ? (
              <ul className="knowledge-entry-tags__chips">
                {entryTags.map((tag) => (
                  <li key={tag.id} className="knowledge-entry-tags__chip">
                    <span>{tag.name}</span>
                    {projectWritable ? (
                      <button
                        type="button"
                        title={`Remove ${tag.name}`}
                        disabled={tagsLocked}
                        onClick={() => onDetachTag(tag.id)}
                      >
                        ×
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {projectWritable ? (
              <div className="knowledge-entry-tags__add">
                <label className="field knowledge-entry-tags__add-field">
                  <span className="visually-hidden">Add tag</span>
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
                        ? "No more tags to add"
                        : "Add tag…"}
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
            aria-label="Entry relationships"
          >
            <div className="knowledge-entry-relationships__header">
              <span className="field__label">Relationships</span>
            </div>

            {relationshipsLoading ? (
              <p className="status">Loading relationships…</p>
            ) : null}
            {relationshipsError ? (
              <p className="status status--error">{relationshipsError}</p>
            ) : null}

            {!relationshipsLoading && relationshipRows.length === 0 ? (
              <p className="tree-empty">No relationships on this entry.</p>
            ) : null}

            {!relationshipsLoading && relationshipRows.length > 0 ? (
              <ul className="knowledge-entry-relationships__list">
                {relationshipRows.map((row) => {
                  const counterpart = counterpartForRow(row);
                  const rel = row.relationship;
                  return (
                    <li
                      key={`${row.kind}-${rel.id}`}
                      className="knowledge-entry-relationships__row"
                    >
                      <div className="knowledge-entry-relationships__meta">
                        <span className="knowledge-entry-relationships__direction">
                          {directionLabel(rel.direction)}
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
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={relationshipsLocked}
                            onClick={() => onDeleteRelationship(row)}
                          >
                            Delete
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
                  disabled={relationshipsLocked}
                  onClick={onAddEntryRelationship}
                >
                  Add entry relationship…
                </button>
                <button
                  type="button"
                  disabled={relationshipsLocked}
                  onClick={onAddChapterRelationship}
                >
                  Add chapter relationship…
                </button>
              </div>
            ) : null}
          </div>

          <label className="field">
            <span>Content (Markdown)</span>
            <textarea
              className="knowledge-entry-detail__content"
              value={draft.content}
              disabled={locked}
              rows={16}
              onChange={(event) => onChange({ content: event.target.value })}
            />
          </label>
        </div>
      ) : null}
    </section>
  );
}
