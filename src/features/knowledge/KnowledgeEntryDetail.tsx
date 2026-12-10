import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";

export type KnowledgeEntryDraft = {
  name: string;
  summary: string;
  content: string;
};

type KnowledgeEntryDetailProps = {
  hasSelection: boolean;
  draft: KnowledgeEntryDraft | null;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
  error: string | null;
  projectWritable: boolean;
  editorFrozen: boolean;
  onChange: (patch: Partial<KnowledgeEntryDraft>) => void;
  onSave: () => void;
  onDelete: () => void;
};

export function KnowledgeEntryDetail({
  hasSelection,
  draft,
  dirty,
  loading,
  saving,
  error,
  projectWritable,
  editorFrozen,
  onChange,
  onSave,
  onDelete,
}: KnowledgeEntryDetailProps) {
  const locked = !projectWritable || editorFrozen || saving;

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
            <button
              type="button"
              disabled={locked}
              onClick={onDelete}
            >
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
