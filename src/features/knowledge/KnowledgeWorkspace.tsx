import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "../../components/PageHeader";
import { AppError } from "../../services/errors";
import {
  createKnowledgeEntry,
  deleteKnowledgeEntry,
  getKnowledgeEntry,
  listKnowledgeEntries,
  previewDeleteKnowledgeEntry,
  updateKnowledgeEntry,
} from "../../services/knowledgeEntries";
import {
  createCustomKnowledgeType,
  deleteCustomKnowledgeType,
  listKnowledgeTypes,
  previewDeleteCustomKnowledgeType,
  updateCustomKnowledgeType,
} from "../../services/knowledgeTypes";
import {
  attachTagToEntry,
  createTag,
  deleteTag,
  detachTagFromEntry,
  listEntryTags,
  listTags,
  previewDeleteTag,
  renameTag,
} from "../../services/tags";
import type {
  KnowledgeEntry,
  KnowledgeEntrySummary,
} from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import { formatProjectStatus, type Project } from "../../types/project";
import type { Tag } from "../../types/tag";
import {
  isEditorFrozen,
  registerLeaveSource,
  requestLeaveWorkspace,
  requestScopedLeave,
  subscribeEditorFrozen,
} from "../writing/editorSession";
import {
  KnowledgeEntryDetail,
  type KnowledgeEntryDraft,
} from "./KnowledgeEntryDetail";
import {
  KnowledgeEntryFormDialog,
  type KnowledgeEntryFormValues,
} from "./KnowledgeEntryFormDialog";
import { KnowledgeEntryList } from "./KnowledgeEntryList";
import {
  KnowledgeTagFormDialog,
  type KnowledgeTagFormValues,
} from "./KnowledgeTagFormDialog";
import { KnowledgeTagList, type TagFilterId } from "./KnowledgeTagList";
import {
  KnowledgeTypeFormDialog,
  type KnowledgeTypeFormValues,
} from "./KnowledgeTypeFormDialog";
import { KnowledgeTypeList, type TypeFilterId } from "./KnowledgeTypeList";

type KnowledgeWorkspaceProps = {
  project: Project;
  onBack: () => void;
};

type TypeDialogState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; type: KnowledgeType };

type TagDialogState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "rename"; tag: Tag };

type EntryDialogState = { kind: "closed" } | { kind: "create" };

export function KnowledgeWorkspace({ project, onBack }: KnowledgeWorkspaceProps) {
  const projectWritable = project.status !== "archived";

  const [types, setTypes] = useState<KnowledgeType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [tags, setTags] = useState<Tag[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);
  const [tagsError, setTagsError] = useState<string | null>(null);

  const [selectedTypeId, setSelectedTypeId] = useState<TypeFilterId>("all");
  const [selectedTagId, setSelectedTagId] = useState<TagFilterId>("all");

  const [entries, setEntries] = useState<KnowledgeEntrySummary[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [entriesError, setEntriesError] = useState<string | null>(null);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [loadedEntry, setLoadedEntry] = useState<KnowledgeEntry | null>(null);
  const [draft, setDraft] = useState<KnowledgeEntryDraft | null>(null);
  const [entryLoading, setEntryLoading] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [entryTags, setEntryTags] = useState<Tag[]>([]);
  const [entryTagsLoading, setEntryTagsLoading] = useState(false);
  const [entryTagsError, setEntryTagsError] = useState<string | null>(null);
  const [entryTagBusy, setEntryTagBusy] = useState(false);

  const [typeDialog, setTypeDialog] = useState<TypeDialogState>({ kind: "closed" });
  const [typeDialogBusy, setTypeDialogBusy] = useState(false);
  const [typeDialogError, setTypeDialogError] = useState<string | null>(null);

  const [tagDialog, setTagDialog] = useState<TagDialogState>({ kind: "closed" });
  const [tagDialogBusy, setTagDialogBusy] = useState(false);
  const [tagDialogError, setTagDialogError] = useState<string | null>(null);

  const [entryDialog, setEntryDialog] = useState<EntryDialogState>({ kind: "closed" });
  const [entryDialogBusy, setEntryDialogBusy] = useState(false);
  const [entryDialogError, setEntryDialogError] = useState<string | null>(null);

  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());

  const typesTokenRef = useRef(0);
  const tagsTokenRef = useRef(0);
  const entriesTokenRef = useRef(0);
  const entryTokenRef = useRef(0);
  const entryTagsTokenRef = useRef(0);

  const loadedEntryRef = useRef<KnowledgeEntry | null>(null);
  const draftRef = useRef<KnowledgeEntryDraft | null>(null);
  const selectedEntryIdRef = useRef<string | null>(null);
  const selectedTypeIdRef = useRef<TypeFilterId>("all");
  const selectedTagIdRef = useRef<TagFilterId>("all");
  const dirtyRef = useRef(false);

  const dirty =
    !!loadedEntry &&
    !!draft &&
    (draft.name !== loadedEntry.name ||
      draft.summary !== loadedEntry.summary ||
      draft.content !== loadedEntry.content);

  dirtyRef.current = dirty;
  loadedEntryRef.current = loadedEntry;
  draftRef.current = draft;
  selectedEntryIdRef.current = selectedEntryId;
  selectedTypeIdRef.current = selectedTypeId;
  selectedTagIdRef.current = selectedTagId;

  useEffect(() => subscribeEditorFrozen(setEditorFrozen), []);

  const clearSelection = useCallback(() => {
    entryTokenRef.current += 1;
    entryTagsTokenRef.current += 1;
    setSelectedEntryId(null);
    setLoadedEntry(null);
    setDraft(null);
    setEntryError(null);
    setEntryLoading(false);
    setEntryTags([]);
    setEntryTagsError(null);
    setEntryTagsLoading(false);
    setEntryTagBusy(false);
  }, []);

  const applyLoadedEntry = useCallback((entry: KnowledgeEntry) => {
    setLoadedEntry(entry);
    setDraft({
      name: entry.name,
      summary: entry.summary,
      content: entry.content,
    });
    setEntryError(null);
  }, []);

  const flushSave = useCallback(async (): Promise<boolean> => {
    const current = loadedEntryRef.current;
    const currentDraft = draftRef.current;
    if (!current || !currentDraft) {
      return true;
    }
    if (
      currentDraft.name === current.name &&
      currentDraft.summary === current.summary &&
      currentDraft.content === current.content
    ) {
      return true;
    }
    const trimmedName = currentDraft.name.trim();
    if (!trimmedName) {
      setEntryError("Entry name is required.");
      return false;
    }
    setSaving(true);
    setEntryError(null);
    try {
      const updated = await updateKnowledgeEntry({
        id: current.id,
        name: trimmedName,
        summary: currentDraft.summary,
        content: currentDraft.content,
        // Preserve opaque custom_fields; never invent or clear via UI.
        customFields: current.custom_fields,
      });
      if (selectedEntryIdRef.current !== updated.id) {
        return true;
      }
      applyLoadedEntry(updated);
      setEntries((prev) =>
        prev.map((row) =>
          row.id === updated.id
            ? {
                ...row,
                name: updated.name,
                summary: updated.summary,
                custom_fields: updated.custom_fields,
                updated_at: updated.updated_at,
              }
            : row,
        ),
      );
      return true;
    } catch (error) {
      setEntryError(formatError(error));
      return false;
    } finally {
      setSaving(false);
    }
  }, [applyLoadedEntry]);

  const discardDraft = useCallback(() => {
    const current = loadedEntryRef.current;
    if (!current) {
      setDraft(null);
      return;
    }
    setDraft({
      name: current.name,
      summary: current.summary,
      content: current.content,
    });
    setEntryError(null);
  }, []);

  useEffect(() => {
    registerLeaveSource("knowledge", {
      isDirty: () => dirtyRef.current,
      flushSave,
      discard: discardDraft,
    });
    return () => {
      registerLeaveSource("knowledge", null);
    };
  }, [discardDraft, flushSave]);

  const refreshTypes = useCallback(async () => {
    const token = ++typesTokenRef.current;
    setTypesLoading(true);
    setTypesError(null);
    try {
      const rows = await listKnowledgeTypes(project.id);
      if (token !== typesTokenRef.current) {
        return;
      }
      setTypes(rows);
    } catch (error) {
      if (token !== typesTokenRef.current) {
        return;
      }
      setTypesError(formatError(error));
    } finally {
      if (token === typesTokenRef.current) {
        setTypesLoading(false);
      }
    }
  }, [project.id]);

  const refreshTags = useCallback(async () => {
    const token = ++tagsTokenRef.current;
    setTagsLoading(true);
    setTagsError(null);
    try {
      const rows = await listTags(project.id);
      if (token !== tagsTokenRef.current) {
        return;
      }
      setTags(rows);
    } catch (error) {
      if (token !== tagsTokenRef.current) {
        return;
      }
      setTagsError(formatError(error));
      setTags([]);
    } finally {
      if (token === tagsTokenRef.current) {
        setTagsLoading(false);
      }
    }
  }, [project.id]);

  const refreshEntries = useCallback(
    async (typeFilter: TypeFilterId, tagFilter: TagFilterId) => {
      const token = ++entriesTokenRef.current;
      setEntriesLoading(true);
      setEntriesError(null);
      try {
        const rows = await listKnowledgeEntries({
          projectId: project.id,
          typeId: typeFilter === "all" ? null : typeFilter,
          tagId: tagFilter === "all" ? null : tagFilter,
        });
        if (token !== entriesTokenRef.current) {
          return;
        }
        setEntries(rows);
      } catch (error) {
        if (token !== entriesTokenRef.current) {
          return;
        }
        setEntriesError(formatError(error));
        setEntries([]);
      } finally {
        if (token === entriesTokenRef.current) {
          setEntriesLoading(false);
        }
      }
    },
    [project.id],
  );

  const refreshEntryTags = useCallback(async (entryId: string) => {
    const token = ++entryTagsTokenRef.current;
    setEntryTagsLoading(true);
    setEntryTagsError(null);
    try {
      const rows = await listEntryTags(entryId);
      if (token !== entryTagsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setEntryTags(rows);
    } catch (error) {
      if (token !== entryTagsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setEntryTagsError(formatError(error));
      setEntryTags([]);
    } finally {
      if (token === entryTagsTokenRef.current) {
        setEntryTagsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    // Project changed: reset panes and reload types/tags/entries.
    typesTokenRef.current += 1;
    tagsTokenRef.current += 1;
    entriesTokenRef.current += 1;
    entryTokenRef.current += 1;
    entryTagsTokenRef.current += 1;
    setSelectedTypeId("all");
    setSelectedTagId("all");
    setTags([]);
    setEntries([]);
    clearSelection();
    setActionError(null);
    setTagDialog({ kind: "closed" });
    setTagDialogError(null);
    void refreshTypes();
    void refreshTags();
    void refreshEntries("all", "all");
  }, [project.id, clearSelection, refreshTypes, refreshTags, refreshEntries]);

  useEffect(() => {
    if (!selectedEntryId) {
      return;
    }
    const entryId = selectedEntryId;
    const token = ++entryTokenRef.current;
    setEntryLoading(true);
    setEntryError(null);
    void (async () => {
      try {
        const entry = await getKnowledgeEntry(entryId);
        if (token !== entryTokenRef.current) {
          return;
        }
        if (entry.project_id !== project.id) {
          setEntryError("Entry does not belong to this project.");
          setLoadedEntry(null);
          setDraft(null);
          return;
        }
        applyLoadedEntry(entry);
      } catch (error) {
        if (token !== entryTokenRef.current) {
          return;
        }
        setEntryError(formatError(error));
        setLoadedEntry(null);
        setDraft(null);
      } finally {
        if (token === entryTokenRef.current) {
          setEntryLoading(false);
        }
      }
    })();
  }, [selectedEntryId, project.id, applyLoadedEntry]);

  useEffect(() => {
    if (!selectedEntryId) {
      entryTagsTokenRef.current += 1;
      setEntryTags([]);
      setEntryTagsError(null);
      setEntryTagsLoading(false);
      return;
    }
    void refreshEntryTags(selectedEntryId);
  }, [selectedEntryId, project.id, refreshEntryTags]);

  async function guardEntryLeave(): Promise<boolean> {
    if (isEditorFrozen()) {
      return false;
    }
    if (!dirtyRef.current) {
      return true;
    }
    return requestScopedLeave({
      isDirty: () => dirtyRef.current,
      flushSave,
      discard: discardDraft,
    });
  }

  async function handleSelectType(next: TypeFilterId) {
    if (next === selectedTypeId) {
      return;
    }
    const allowed = await guardEntryLeave();
    if (!allowed) {
      return;
    }
    setSelectedTypeId(next);
    clearSelection();
    await refreshEntries(next, selectedTagIdRef.current);
  }

  async function handleSelectTag(next: TagFilterId) {
    if (next === selectedTagId) {
      return;
    }
    const allowed = await guardEntryLeave();
    if (!allowed) {
      return;
    }
    setSelectedTagId(next);
    clearSelection();
    await refreshEntries(selectedTypeIdRef.current, next);
  }

  async function handleSelectEntry(nextId: string) {
    if (nextId === selectedEntryId) {
      return;
    }
    const allowed = await guardEntryLeave();
    if (!allowed) {
      return;
    }
    setSelectedEntryId(nextId);
  }

  async function handleBack() {
    if (leaving) {
      return;
    }
    setLeaving(true);
    try {
      const allowed = await requestLeaveWorkspace();
      if (!allowed) {
        return;
      }
      onBack();
    } finally {
      setLeaving(false);
    }
  }

  async function handleTypeSubmit(values: KnowledgeTypeFormValues) {
    setTypeDialogBusy(true);
    setTypeDialogError(null);
    try {
      if (typeDialog.kind === "create") {
        await createCustomKnowledgeType({
          projectId: project.id,
          name: values.name,
          description: values.description || null,
          schema: "{}",
        });
      } else if (typeDialog.kind === "edit") {
        await updateCustomKnowledgeType({
          id: typeDialog.type.id,
          name: values.name,
          description: values.description,
          // Preserve opaque schema; UI does not edit field definitions yet.
          schema: typeDialog.type.schema,
        });
      }
      setTypeDialog({ kind: "closed" });
      await refreshTypes();
    } catch (error) {
      setTypeDialogError(formatError(error));
    } finally {
      setTypeDialogBusy(false);
    }
  }

  async function handleTagSubmit(values: KnowledgeTagFormValues) {
    setTagDialogBusy(true);
    setTagDialogError(null);
    try {
      if (tagDialog.kind === "create") {
        await createTag({
          projectId: project.id,
          name: values.name,
        });
      } else if (tagDialog.kind === "rename") {
        await renameTag({
          id: tagDialog.tag.id,
          name: values.name,
        });
      }
      setTagDialog({ kind: "closed" });
      await refreshTags();
      if (selectedEntryIdRef.current) {
        await refreshEntryTags(selectedEntryIdRef.current);
      }
    } catch (error) {
      setTagDialogError(formatError(error));
    } finally {
      setTagDialogBusy(false);
    }
  }

  async function handleDeleteTag(tag: Tag) {
    if (!projectWritable) {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteTag(tag.id);
      const entryLabel =
        preview.entry_count === 1 ? "1 entry" : `${preview.entry_count} entries`;
      const confirmed = window.confirm(
        preview.entry_count > 0
          ? `Delete tag “${preview.name}”? It is used by ${entryLabel}. Those entries will keep their content; only the tag link will be removed.`
          : `Delete tag “${preview.name}”?`,
      );
      if (!confirmed) {
        return;
      }
      await deleteTag(tag.id);

      const nextTagFilter: TagFilterId =
        selectedTagIdRef.current === tag.id ? "all" : selectedTagIdRef.current;
      if (nextTagFilter !== selectedTagIdRef.current) {
        setSelectedTagId("all");
      }

      await refreshTags();
      await refreshEntries(selectedTypeIdRef.current, nextTagFilter);
      if (selectedEntryIdRef.current) {
        await refreshEntryTags(selectedEntryIdRef.current);
      }
    } catch (error) {
      setActionError(formatError(error));
    }
  }

  async function handleAttachTag(tagId: string) {
    const entryId = selectedEntryIdRef.current;
    if (!projectWritable || !entryId) {
      return;
    }
    setEntryTagBusy(true);
    setEntryTagsError(null);
    try {
      await attachTagToEntry({ entryId, tagId });
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      await refreshEntryTags(entryId);
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setEntryTagsError(formatError(error));
    } finally {
      if (selectedEntryIdRef.current === entryId) {
        setEntryTagBusy(false);
      }
    }
  }

  async function handleDetachTag(tagId: string) {
    const entryId = selectedEntryIdRef.current;
    if (!projectWritable || !entryId) {
      return;
    }
    setEntryTagBusy(true);
    setEntryTagsError(null);
    try {
      await detachTagFromEntry({ entryId, tagId });
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      await refreshEntryTags(entryId);
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setEntryTagsError(formatError(error));
    } finally {
      if (selectedEntryIdRef.current === entryId) {
        setEntryTagBusy(false);
      }
    }
  }

  async function handleDeleteType(type: KnowledgeType) {
    if (!projectWritable || type.is_builtin) {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteCustomKnowledgeType(type.id);
      const confirmed = window.confirm(
        preview.entry_count > 0
          ? `Delete type “${type.name}”? It has ${preview.entry_count} entr${
              preview.entry_count === 1 ? "y" : "ies"
            }. Entries using this type will also be deleted.`
          : `Delete type “${type.name}”?`,
      );
      if (!confirmed) {
        return;
      }
      if (dirtyRef.current && loadedEntryRef.current?.type_id === type.id) {
        const allowed = await guardEntryLeave();
        if (!allowed) {
          return;
        }
      }
      await deleteCustomKnowledgeType(type.id);
      if (selectedTypeId === type.id) {
        setSelectedTypeId("all");
        clearSelection();
        await refreshEntries("all", selectedTagIdRef.current);
      } else {
        if (loadedEntryRef.current?.type_id === type.id) {
          clearSelection();
        }
        await refreshEntries(selectedTypeId, selectedTagIdRef.current);
      }
      await refreshTypes();
    } catch (error) {
      setActionError(formatError(error));
    }
  }

  async function handleEntryCreate(values: KnowledgeEntryFormValues) {
    setEntryDialogBusy(true);
    setEntryDialogError(null);
    try {
      const created = await createKnowledgeEntry({
        projectId: project.id,
        typeId: values.typeId,
        name: values.name,
        summary: "",
        content: "",
        customFields: "{}",
      });
      setEntryDialog({ kind: "closed" });
      // Prefer showing the new entry's type filter so it is visible.
      const nextTypeFilter: TypeFilterId =
        selectedTypeId === "all" || selectedTypeId === created.type_id
          ? selectedTypeId
          : created.type_id;
      // Never auto-attach the active tag filter; reset so the new entry stays visible.
      setSelectedTypeId(nextTypeFilter);
      setSelectedTagId("all");
      await refreshEntries(nextTypeFilter, "all");
      setSelectedEntryId(created.id);
    } catch (error) {
      setEntryDialogError(formatError(error));
    } finally {
      setEntryDialogBusy(false);
    }
  }

  async function handleDeleteEntry() {
    if (!projectWritable || !loadedEntry) {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteKnowledgeEntry(loadedEntry.id);
      const entryName = preview.name || loadedEntry.name;
      const confirmed = window.confirm(
        preview.relationship_count > 0
          ? `Delete entry “${entryName}”? It has ${preview.relationship_count} relationship${
              preview.relationship_count === 1 ? "" : "s"
            }, which will also be removed.`
          : `Delete entry “${entryName}”? This cannot be undone.`,
      );
      if (!confirmed) {
        return;
      }
      const id = loadedEntry.id;
      await deleteKnowledgeEntry(id);
      clearSelection();
      await refreshEntries(selectedTypeIdRef.current, selectedTagIdRef.current);
    } catch (error) {
      setActionError(formatError(error));
    }
  }

  function handleDraftChange(patch: Partial<KnowledgeEntryDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  const typeFilterLabel =
    selectedTypeId === "all"
      ? "All types"
      : (types.find((item) => item.id === selectedTypeId)?.name ?? "Selected type");
  const tagFilterLabel =
    selectedTagId === "all"
      ? "All tags"
      : (tags.find((item) => item.id === selectedTagId)?.name ?? "Selected tag");
  const filterLabel = `${typeFilterLabel} · ${tagFilterLabel}`;
  const availableTags = tags.filter(
    (tag) => !entryTags.some((entryTag) => entryTag.id === tag.id),
  );

  return (
    <div className="knowledge-workspace">
      <div className="panel knowledge-workspace__header">
        <div className="panel-toolbar">
          <div>
            <button
              type="button"
              className="linkish"
              disabled={leaving}
              onClick={() => void handleBack()}
            >
              ← Back to projects
            </button>
            <PageHeader
              title={project.name}
              description={`${formatProjectStatus(project.status)}${
                project.description ? ` · ${project.description}` : ""
              }`}
            />
          </div>
        </div>
      </div>

      {actionError ? (
        <p className="status status--error banner-error">{actionError}</p>
      ) : null}

      <div className="split-layout split-layout--knowledge">
        <div className="knowledge-workspace__rail">
          <KnowledgeTypeList
            types={types}
            selectedTypeId={selectedTypeId}
            projectWritable={projectWritable}
            loading={typesLoading}
            error={typesError}
            onSelect={(id) => void handleSelectType(id)}
            onCreate={() => {
              setTypeDialogError(null);
              setTypeDialog({ kind: "create" });
            }}
            onEdit={(type) => {
              setTypeDialogError(null);
              setTypeDialog({ kind: "edit", type });
            }}
            onDelete={(type) => void handleDeleteType(type)}
          />

          <KnowledgeTagList
            tags={tags}
            selectedTagId={selectedTagId}
            projectWritable={projectWritable}
            loading={tagsLoading}
            error={tagsError}
            onSelect={(id) => void handleSelectTag(id)}
            onCreate={() => {
              setTagDialogError(null);
              setTagDialog({ kind: "create" });
            }}
            onRename={(tag) => {
              setTagDialogError(null);
              setTagDialog({ kind: "rename", tag });
            }}
            onDelete={(tag) => void handleDeleteTag(tag)}
            onRetry={() => void refreshTags()}
          />
        </div>

        <KnowledgeEntryList
          entries={entries}
          selectedEntryId={selectedEntryId}
          projectWritable={projectWritable}
          loading={entriesLoading}
          error={entriesError}
          filterLabel={filterLabel}
          onSelect={(id) => void handleSelectEntry(id)}
          onCreate={() => {
            setEntryDialogError(null);
            setEntryDialog({ kind: "create" });
          }}
        />

        <KnowledgeEntryDetail
          hasSelection={selectedEntryId !== null}
          draft={draft}
          dirty={dirty}
          loading={entryLoading}
          saving={saving}
          error={entryError}
          projectWritable={projectWritable}
          editorFrozen={editorFrozen}
          entryTags={entryTags}
          availableTags={availableTags}
          entryTagsLoading={entryTagsLoading}
          entryTagsError={entryTagsError}
          entryTagBusy={entryTagBusy}
          onChange={handleDraftChange}
          onSave={() => void flushSave()}
          onDelete={() => void handleDeleteEntry()}
          onAttachTag={(tagId) => void handleAttachTag(tagId)}
          onDetachTag={(tagId) => void handleDetachTag(tagId)}
        />
      </div>

      {typeDialog.kind !== "closed" ? (
        <KnowledgeTypeFormDialog
          mode={typeDialog.kind === "create" ? "create" : "edit"}
          initial={typeDialog.kind === "edit" ? typeDialog.type : null}
          busy={typeDialogBusy}
          error={typeDialogError}
          onClose={() => {
            if (!typeDialogBusy) {
              setTypeDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleTypeSubmit}
        />
      ) : null}

      {tagDialog.kind !== "closed" ? (
        <KnowledgeTagFormDialog
          mode={tagDialog.kind === "create" ? "create" : "rename"}
          initial={tagDialog.kind === "rename" ? tagDialog.tag : null}
          busy={tagDialogBusy}
          error={tagDialogError}
          onClose={() => {
            if (!tagDialogBusy) {
              setTagDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleTagSubmit}
        />
      ) : null}

      {entryDialog.kind === "create" ? (
        <KnowledgeEntryFormDialog
          types={types}
          defaultTypeId={selectedTypeId === "all" ? null : selectedTypeId}
          busy={entryDialogBusy}
          error={entryDialogError}
          onClose={() => {
            if (!entryDialogBusy) {
              setEntryDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleEntryCreate}
        />
      ) : null}
    </div>
  );
}

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
