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
import type {
  KnowledgeEntry,
  KnowledgeEntrySummary,
} from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import { formatProjectStatus, type Project } from "../../types/project";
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

type EntryDialogState = { kind: "closed" } | { kind: "create" };

export function KnowledgeWorkspace({ project, onBack }: KnowledgeWorkspaceProps) {
  const projectWritable = project.status !== "archived";

  const [types, setTypes] = useState<KnowledgeType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [selectedTypeId, setSelectedTypeId] = useState<TypeFilterId>("all");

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

  const [typeDialog, setTypeDialog] = useState<TypeDialogState>({ kind: "closed" });
  const [typeDialogBusy, setTypeDialogBusy] = useState(false);
  const [typeDialogError, setTypeDialogError] = useState<string | null>(null);

  const [entryDialog, setEntryDialog] = useState<EntryDialogState>({ kind: "closed" });
  const [entryDialogBusy, setEntryDialogBusy] = useState(false);
  const [entryDialogError, setEntryDialogError] = useState<string | null>(null);

  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());

  const typesTokenRef = useRef(0);
  const entriesTokenRef = useRef(0);
  const entryTokenRef = useRef(0);

  const loadedEntryRef = useRef<KnowledgeEntry | null>(null);
  const draftRef = useRef<KnowledgeEntryDraft | null>(null);
  const selectedEntryIdRef = useRef<string | null>(null);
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

  useEffect(() => subscribeEditorFrozen(setEditorFrozen), []);

  const clearSelection = useCallback(() => {
    entryTokenRef.current += 1;
    setSelectedEntryId(null);
    setLoadedEntry(null);
    setDraft(null);
    setEntryError(null);
    setEntryLoading(false);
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

  const refreshEntries = useCallback(
    async (typeFilter: TypeFilterId) => {
      const token = ++entriesTokenRef.current;
      setEntriesLoading(true);
      setEntriesError(null);
      try {
        const rows = await listKnowledgeEntries({
          projectId: project.id,
          typeId: typeFilter === "all" ? null : typeFilter,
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

  useEffect(() => {
    // Project changed: reset panes and reload types/entries.
    typesTokenRef.current += 1;
    entriesTokenRef.current += 1;
    entryTokenRef.current += 1;
    setSelectedTypeId("all");
    setEntries([]);
    clearSelection();
    setActionError(null);
    void refreshTypes();
    void refreshEntries("all");
  }, [project.id, clearSelection, refreshTypes, refreshEntries]);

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
    await refreshEntries(next);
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
        await refreshEntries("all");
      } else {
        if (loadedEntryRef.current?.type_id === type.id) {
          clearSelection();
        }
        await refreshEntries(selectedTypeId);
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
      const nextFilter: TypeFilterId =
        selectedTypeId === "all" || selectedTypeId === created.type_id
          ? selectedTypeId
          : created.type_id;
      setSelectedTypeId(nextFilter);
      await refreshEntries(nextFilter);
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
      const confirmed = window.confirm(
        `Delete entry “${preview.name || loadedEntry.name}”? This cannot be undone.`,
      );
      if (!confirmed) {
        return;
      }
      const id = loadedEntry.id;
      await deleteKnowledgeEntry(id);
      clearSelection();
      await refreshEntries(selectedTypeId);
    } catch (error) {
      setActionError(formatError(error));
    }
  }

  function handleDraftChange(patch: Partial<KnowledgeEntryDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  const filterLabel =
    selectedTypeId === "all"
      ? "All types"
      : (types.find((item) => item.id === selectedTypeId)?.name ?? "Selected type");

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
          onChange={handleDraftChange}
          onSave={() => void flushSave()}
          onDelete={() => void handleDeleteEntry()}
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
