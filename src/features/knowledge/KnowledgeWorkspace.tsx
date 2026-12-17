import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { createDraftHistory } from "../../components/draftHistory";
import { Icon } from "../../components/Icon";
import type { TextEditHistoryControls } from "../../components/TextEditContextMenu";
import { subscribeAgentDataChanged } from "../agent/agentDataChanged";
import {
  DEFAULT_WORKSPACE_PANE_DEFAULTS,
  KNOWLEDGE_DETAIL_OPEN_KEY,
  KNOWLEDGE_ENTRIES_OPEN_KEY,
  KNOWLEDGE_FILTERS_OPEN_KEY,
  KNOWLEDGE_GRAPH_OPEN_KEY,
  KNOWLEDGE_SPLIT_WIDTHS_KEY,
  readWorkspaceFlag,
  subscribeWorkspaceLayoutChanged,
  writeWorkspaceFlag,
} from "../../preferences/workspaceLayoutStore";
import {
  getLocale,
  knowledgeTypeDisplayName,
  t,
  useT,
} from "../../i18n";
import { WritingSplitLayout } from "../writing/WritingSplitLayout";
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
import { listChapters } from "../../services/chapters";
import {
  createChapterEntryRelationship,
  createEntryRelationship,
  deleteRelationship,
  listEntryChapterRelationships,
  listEntryRelationships,
  updateChapterEntryRelationship,
  updateRelationship,
} from "../../services/relationships";
import {
  acceptRelationshipSuggestion,
  dismissRelationshipSuggestion,
  recomputeEntryRelationshipSuggestions,
} from "../../services/relationshipSuggestions";
import type { RelationshipSuggestionView } from "../../types/relationshipSuggestion";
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
import type { ChapterSummary } from "../../types/chapter";
import type {
  KnowledgeEntry,
  KnowledgeEntrySummary,
} from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import { formatProjectStatus, type Project } from "../../types/project";
import type {
  ChapterEntryRelationshipView,
  EntryRelationshipView,
} from "../../types/relationship";
import type { Tag } from "../../types/tag";
import { registerWorkspaceSaveShortcut } from "../workspaceSaveShortcut";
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
  type RelationshipRow,
} from "./KnowledgeEntryDetail";
import {
  KnowledgeEntryFormDialog,
  type KnowledgeEntryFormValues,
} from "./KnowledgeEntryFormDialog";
import { KnowledgeEntryList } from "./KnowledgeEntryList";
import { RelationshipGraphPanel } from "./RelationshipGraphPanel";
import {
  KnowledgeRelationshipFormDialog,
  type CreateChapterRelationshipFormValues,
  type CreateEntryRelationshipFormValues,
  type EditRelationshipFormValues,
} from "./KnowledgeRelationshipFormDialog";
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
import {
  areCustomFieldsDirty,
  loadEntryCustomFieldsState,
  pickSchemaFieldDraft,
  prepareCustomFieldsJsonForSave,
} from "./knowledgeEntryCustomFieldsState";
import { parseKnowledgeSchema, type KnowledgeField } from "./knowledgeSchema";
import {
  formatCustomFieldsBlockReason,
  type CustomFieldsBlockReason,
} from "./knowledgeSchemaMessages";



type KnowledgeWorkspaceProps = {
  project: Project;
  onBack: () => void;
  /** When set, select this entry after filters reset to all. */
  initialEntryId?: string | null;
  onInitialEntryApplied?: () => void;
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

type EntryDeleteConfirmState =
  | { kind: "closed" }
  | {
      kind: "open";
      id: string;
      message: string;
    };

type TypeDeleteConfirmState =
  | { kind: "closed" }
  | { kind: "open"; type: KnowledgeType; message: string };

type TagDeleteConfirmState =
  | { kind: "closed" }
  | { kind: "open"; tag: Tag; message: string };

type RelationshipDialogState =
  | { kind: "closed" }
  | { kind: "create-entry" }
  | { kind: "create-chapter" }
  | { kind: "edit-entry"; relationships: EntryRelationshipView[] }
  | { kind: "edit-chapter"; relationships: ChapterEntryRelationshipView[] };

type RelationshipDeleteConfirmState =
  | { kind: "closed" }
  | { kind: "open"; rows: RelationshipRow[]; message: string };

type EntryUiError =
  | null
  | { kind: "invoke"; error: unknown }
  | { kind: "nameRequired" }
  | { kind: "mismatch" }
  | { kind: "unsafeSave" };

export function KnowledgeWorkspace({
  project,
  onBack,
  initialEntryId = null,
  onInitialEntryApplied,
}: KnowledgeWorkspaceProps) {
  const translate = useT();
  const projectWritable = project.status !== "archived";
  const initialEntryIdRef = useRef<string | null>(initialEntryId);
  const onInitialEntryAppliedRef = useRef(onInitialEntryApplied);
  initialEntryIdRef.current = initialEntryId;
  onInitialEntryAppliedRef.current = onInitialEntryApplied;

  const [types, setTypes] = useState<KnowledgeType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState<unknown | null>(null);

  const [tags, setTags] = useState<Tag[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);
  const [tagsError, setTagsError] = useState<unknown | null>(null);

  const [selectedTypeId, setSelectedTypeId] = useState<TypeFilterId>("all");
  const [selectedTagId, setSelectedTagId] = useState<TagFilterId>("all");

  const [entries, setEntries] = useState<KnowledgeEntrySummary[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [entriesError, setEntriesError] = useState<unknown | null>(null);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [loadedEntry, setLoadedEntry] = useState<KnowledgeEntry | null>(null);
  const [draft, setDraft] = useState<KnowledgeEntryDraft | null>(null);
  const [entryLoading, setEntryLoading] = useState(false);
  const [entryError, setEntryError] = useState<EntryUiError>(null);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<unknown | null>(null);

  const [entryTags, setEntryTags] = useState<Tag[]>([]);
  const [entryTagsLoading, setEntryTagsLoading] = useState(false);
  const [entryTagsError, setEntryTagsError] = useState<unknown | null>(null);
  const [entryTagBusy, setEntryTagBusy] = useState(false);

  const [entryRelationships, setEntryRelationships] = useState<
    EntryRelationshipView[]
  >([]);
  const [entryChapterRelationships, setEntryChapterRelationships] = useState<
    ChapterEntryRelationshipView[]
  >([]);
  const [relationshipsLoading, setRelationshipsLoading] = useState(false);
  const [relationshipsError, setRelationshipsError] = useState<unknown | null>(
    null,
  );
  const [relationshipBusy, setRelationshipBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<RelationshipSuggestionView[]>(
    [],
  );
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<unknown | null>(
    null,
  );
  const [suggestionBusy, setSuggestionBusy] = useState(false);
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(() =>
    readWorkspaceFlag(
      KNOWLEDGE_FILTERS_OPEN_KEY,
      DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeFiltersOpen,
    ),
  );
  const [entriesOpen, setEntriesOpen] = useState(() =>
    readWorkspaceFlag(
      KNOWLEDGE_ENTRIES_OPEN_KEY,
      DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeEntriesOpen,
    ),
  );
  const [detailOpen, setDetailOpen] = useState(() =>
    readWorkspaceFlag(
      KNOWLEDGE_DETAIL_OPEN_KEY,
      DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeDetailOpen,
    ),
  );
  const [graphOpen, setGraphOpen] = useState(() =>
    readWorkspaceFlag(
      KNOWLEDGE_GRAPH_OPEN_KEY,
      DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeGraphOpen,
    ),
  );
  const [graphRefreshToken, setGraphRefreshToken] = useState(0);
  const bumpGraphRefresh = useCallback(() => {
    setGraphRefreshToken((n) => n + 1);
  }, []);

  useEffect(() => {
    return subscribeWorkspaceLayoutChanged(() => {
      setFiltersOpen(
        readWorkspaceFlag(
          KNOWLEDGE_FILTERS_OPEN_KEY,
          DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeFiltersOpen,
        ),
      );
      setEntriesOpen(
        readWorkspaceFlag(
          KNOWLEDGE_ENTRIES_OPEN_KEY,
          DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeEntriesOpen,
        ),
      );
      setDetailOpen(
        readWorkspaceFlag(
          KNOWLEDGE_DETAIL_OPEN_KEY,
          DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeDetailOpen,
        ),
      );
      setGraphOpen(
        readWorkspaceFlag(
          KNOWLEDGE_GRAPH_OPEN_KEY,
          DEFAULT_WORKSPACE_PANE_DEFAULTS.knowledgeGraphOpen,
        ),
      );
      setLayoutEpoch((value) => value + 1);
    });
  }, []);

  function openPaneCount(
    next: Partial<{
      filters: boolean;
      entries: boolean;
      detail: boolean;
      graph: boolean;
    }> = {},
  ): number {
    const filters = next.filters ?? filtersOpen;
    const entries = next.entries ?? entriesOpen;
    const detail = next.detail ?? detailOpen;
    const graph = next.graph ?? graphOpen;
    return (
      (filters ? 1 : 0) +
      (entries ? 1 : 0) +
      (detail ? 1 : 0) +
      (graph ? 1 : 0)
    );
  }

  function toggleFilters(): void {
    const next = !filtersOpen;
    if (!next && openPaneCount({ filters: false }) === 0) {
      return;
    }
    setFiltersOpen(next);
    writeWorkspaceFlag(KNOWLEDGE_FILTERS_OPEN_KEY, next);
  }

  function toggleEntries(): void {
    const next = !entriesOpen;
    if (!next && openPaneCount({ entries: false }) === 0) {
      return;
    }
    setEntriesOpen(next);
    writeWorkspaceFlag(KNOWLEDGE_ENTRIES_OPEN_KEY, next);
  }

  function toggleDetail(): void {
    const next = !detailOpen;
    if (!next && openPaneCount({ detail: false }) === 0) {
      return;
    }
    setDetailOpen(next);
    writeWorkspaceFlag(KNOWLEDGE_DETAIL_OPEN_KEY, next);
  }

  function toggleGraph(): void {
    const next = !graphOpen;
    if (!next && openPaneCount({ graph: false }) === 0) {
      return;
    }
    setGraphOpen(next);
    writeWorkspaceFlag(KNOWLEDGE_GRAPH_OPEN_KEY, next);
  }

  function openEntryFromGraph(entryId: string): void {
    if (!detailOpen) {
      setDetailOpen(true);
      writeWorkspaceFlag(KNOWLEDGE_DETAIL_OPEN_KEY, true);
    }
    void handleSelectEntry(entryId);
  }


  const [typeDialog, setTypeDialog] = useState<TypeDialogState>({ kind: "closed" });
  const [typeDialogBusy, setTypeDialogBusy] = useState(false);
  const [typeDialogError, setTypeDialogError] = useState<unknown | null>(null);

  const [tagDialog, setTagDialog] = useState<TagDialogState>({ kind: "closed" });
  const [tagDialogBusy, setTagDialogBusy] = useState(false);
  const [tagDialogError, setTagDialogError] = useState<unknown | null>(null);

  const [entryDialog, setEntryDialog] = useState<EntryDialogState>({ kind: "closed" });
  const [entryDialogBusy, setEntryDialogBusy] = useState(false);
  const [entryDialogError, setEntryDialogError] = useState<unknown | null>(null);
  const [entryDeleteConfirm, setEntryDeleteConfirm] =
    useState<EntryDeleteConfirmState>({ kind: "closed" });
  const [typeDeleteConfirm, setTypeDeleteConfirm] =
    useState<TypeDeleteConfirmState>({ kind: "closed" });
  const [typeDeleteBusy, setTypeDeleteBusy] = useState(false);
  const [tagDeleteConfirm, setTagDeleteConfirm] =
    useState<TagDeleteConfirmState>({ kind: "closed" });
  const [tagDeleteBusy, setTagDeleteBusy] = useState(false);
  const [entryDeleteBusy, setEntryDeleteBusy] = useState(false);

  const [relDialog, setRelDialog] = useState<RelationshipDialogState>({
    kind: "closed",
  });
  const [relDialogBusy, setRelDialogBusy] = useState(false);
  const [relDialogError, setRelDialogError] = useState<unknown | null>(null);
  const [relDeleteConfirm, setRelDeleteConfirm] =
    useState<RelationshipDeleteConfirmState>({ kind: "closed" });
  const [relDeleteBusy, setRelDeleteBusy] = useState(false);
  const [dialogChapters, setDialogChapters] = useState<ChapterSummary[]>([]);
  const [dialogChaptersLoading, setDialogChaptersLoading] = useState(false);
  const [dialogChaptersError, setDialogChaptersError] = useState<unknown | null>(
    null,
  );
  const [dialogEntries, setDialogEntries] = useState<KnowledgeEntrySummary[]>(
    [],
  );
  const [dialogEntriesLoading, setDialogEntriesLoading] = useState(false);
  const [dialogEntriesError, setDialogEntriesError] = useState<unknown | null>(
    null,
  );

  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());

  /** Full parsed custom_fields for the loaded entry (includes orphans). */
  const [customFieldsBaseline, setCustomFieldsBaseline] = useState<
    Record<string, unknown>
  >({});
  const [schemaKeys, setSchemaKeys] = useState<string[]>([]);
  const [customFieldsBlockedReason, setCustomFieldsBlockedReason] = useState<
    CustomFieldsBlockReason | null
  >(null);

  const typesTokenRef = useRef(0);
  const tagsTokenRef = useRef(0);
  const entriesTokenRef = useRef(0);
  const entryTokenRef = useRef(0);
  const entryTagsTokenRef = useRef(0);
  const entryRelsTokenRef = useRef(0);
  const entrySuggestionsTokenRef = useRef(0);
  const dialogChaptersTokenRef = useRef(0);
  const dialogEntriesTokenRef = useRef(0);

  const loadedEntryRef = useRef<KnowledgeEntry | null>(null);
  const draftRef = useRef<KnowledgeEntryDraft | null>(null);
  const draftHistoryRef = useRef(createDraftHistory<KnowledgeEntryDraft>());
  const [historyTick, setHistoryTick] = useState(0);
  const selectedEntryIdRef = useRef<string | null>(null);
  const selectedTypeIdRef = useRef<TypeFilterId>("all");
  const selectedTagIdRef = useRef<TagFilterId>("all");
  const dirtyRef = useRef(false);
  const customFieldsBaselineRef = useRef<Record<string, unknown>>({});
  const schemaKeysRef = useRef<string[]>([]);
  const customFieldsBlockedReasonRef = useRef<CustomFieldsBlockReason | null>(null);
  const typesRef = useRef<KnowledgeType[]>([]);

  const bodyDirty =
    !!loadedEntry &&
    !!draft &&
    (draft.name !== loadedEntry.name ||
      draft.summary !== loadedEntry.summary ||
      draft.content !== loadedEntry.content);

  const customFieldsDirty =
    !!loadedEntry &&
    !!draft &&
    customFieldsBlockedReason === null &&
    areCustomFieldsDirty(
      customFieldsBaseline,
      schemaKeys,
      draft.customFieldsDraft,
    );

  const dirty = bodyDirty || customFieldsDirty;

  dirtyRef.current = dirty;
  loadedEntryRef.current = loadedEntry;
  draftRef.current = draft;
  selectedEntryIdRef.current = selectedEntryId;
  selectedTypeIdRef.current = selectedTypeId;
  selectedTagIdRef.current = selectedTagId;
  customFieldsBaselineRef.current = customFieldsBaseline;
  schemaKeysRef.current = schemaKeys;
  customFieldsBlockedReasonRef.current = customFieldsBlockedReason;
  typesRef.current = types;

  useEffect(() => subscribeEditorFrozen(setEditorFrozen), []);

  const cloneDraft = useCallback((draft: KnowledgeEntryDraft): KnowledgeEntryDraft => {
    return {
      name: draft.name,
      summary: draft.summary,
      content: draft.content,
      customFieldsDraft: { ...draft.customFieldsDraft },
    };
  }, []);

  const clearSelection = useCallback(() => {
    entryTokenRef.current += 1;
    entryTagsTokenRef.current += 1;
    entryRelsTokenRef.current += 1;
    entrySuggestionsTokenRef.current += 1;
    draftHistoryRef.current.clear();
    setHistoryTick((tick) => tick + 1);
    setSelectedEntryId(null);
    setLoadedEntry(null);
    setDraft(null);
    setCustomFieldsBaseline({});
    setSchemaKeys([]);
    setCustomFieldsBlockedReason(null);
    setEntryError(null);
    setEntryLoading(false);
    setEntryTags([]);
    setEntryTagsError(null);
    setEntryTagsLoading(false);
    setEntryTagBusy(false);
    setEntryRelationships([]);
    setEntryChapterRelationships([]);
    setSuggestions([]);
    setSuggestionsError(null);
    setSuggestionsLoading(false);
    setSuggestionBusy(false);
    setRelationshipsError(null);
    setRelationshipsLoading(false);
    setRelationshipBusy(false);
    setRelDialog({ kind: "closed" });
    setRelDialogError(null);
  }, []);

  const applyLoadedEntry = useCallback((entry: KnowledgeEntry) => {
    const customState = loadEntryCustomFieldsState(entry, typesRef.current);
    setLoadedEntry(entry);
    if (!customState.ok) {
      setCustomFieldsBaseline({});
      setSchemaKeys([]);
      setCustomFieldsBlockedReason(customState.reason);
      setDraft({
        name: entry.name,
        summary: entry.summary,
        content: entry.content,
        customFieldsDraft: {},
      });
    } else {
      setCustomFieldsBaseline(customState.baseline);
      setSchemaKeys(customState.schemaKeys);
      setCustomFieldsBlockedReason(null);
      setDraft({
        name: entry.name,
        summary: entry.summary,
        content: entry.content,
        customFieldsDraft: customState.draft,
      });
    }
    draftHistoryRef.current.clear();
    setHistoryTick((tick) => tick + 1);
    setEntryError(null);
  }, []);

  const flushSave = useCallback(async (): Promise<boolean> => {
    const current = loadedEntryRef.current;
    const currentDraft = draftRef.current;
    if (!current || !currentDraft) {
      return true;
    }

    const blockedReason = customFieldsBlockedReasonRef.current;
    if (blockedReason) {
      setEntryError({ kind: "unsafeSave" });
      return false;
    }

    const baseline = customFieldsBaselineRef.current;
    const keys = schemaKeysRef.current;
    const fieldsDirty = areCustomFieldsDirty(
      baseline,
      keys,
      currentDraft.customFieldsDraft,
    );
    const bodyUnchanged =
      currentDraft.name === current.name &&
      currentDraft.summary === current.summary &&
      currentDraft.content === current.content;
    if (bodyUnchanged && !fieldsDirty) {
      return true;
    }

    const trimmedName = currentDraft.name.trim();
    if (!trimmedName) {
      setEntryError({ kind: "nameRequired" });
      return false;
    }

    const customFieldsJson = prepareCustomFieldsJsonForSave(
      baseline,
      keys,
      currentDraft.customFieldsDraft,
    );

    setSaving(true);
    setEntryError(null);
    try {
      const updated = await updateKnowledgeEntry({
        id: current.id,
        name: trimmedName,
        summary: currentDraft.summary,
        content: currentDraft.content,
        customFields: customFieldsJson,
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
      void recomputeEntryRelationshipSuggestions(updated.id)
        .then((rows) => {
          if (selectedEntryIdRef.current !== updated.id) {
            return;
          }
          setSuggestions(rows);
          setSuggestionsError(null);
        })
        .catch((error) => {
          if (selectedEntryIdRef.current !== updated.id) {
            return;
          }
          setSuggestionsError(error);
        });
      return true;
    } catch (error) {
      setEntryError({ kind: "invoke", error });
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
    const baseline = customFieldsBaselineRef.current;
    const keys = schemaKeysRef.current;
    setDraft({
      name: current.name,
      summary: current.summary,
      content: current.content,
      customFieldsDraft: pickSchemaFieldDraft(baseline, keys),
    });
    setEntryError(null);
  }, []);

  const savingRef = useRef(false);
  const projectWritableRef = useRef(projectWritable);
  savingRef.current = saving;
  projectWritableRef.current = projectWritable;

  useEffect(() => {
    registerLeaveSource("knowledge", {
      isDirty: () => dirtyRef.current,
      flushSave,
      discard: discardDraft,
    });
    registerWorkspaceSaveShortcut("knowledge", {
      canSave: () => {
        if (isEditorFrozen()) {
          return false;
        }
        if (!projectWritableRef.current) {
          return false;
        }
        if (savingRef.current) {
          return false;
        }
        if (!dirtyRef.current) {
          return false;
        }
        if (customFieldsBlockedReasonRef.current !== null) {
          return false;
        }
        return selectedEntryIdRef.current !== null && draftRef.current !== null;
      },
      save: async () => {
        await flushSave();
      },
    });
    return () => {
      registerLeaveSource("knowledge", null);
      registerWorkspaceSaveShortcut("knowledge", null);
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
      setTypesError(error);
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
      setTagsError(error);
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
        setEntriesError(error);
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
      setEntryTagsError(error);
      setEntryTags([]);
    } finally {
      if (token === entryTagsTokenRef.current) {
        setEntryTagsLoading(false);
      }
    }
  }, []);

  const refreshEntryRelationships = useCallback(async (entryId: string) => {
    const token = ++entryRelsTokenRef.current;
    setRelationshipsLoading(true);
    setRelationshipsError(null);
    try {
      const [entryRows, chapterRows] = await Promise.all([
        listEntryRelationships(entryId),
        listEntryChapterRelationships(entryId),
      ]);
      if (token !== entryRelsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setEntryRelationships(entryRows);
      setEntryChapterRelationships(chapterRows);
    } catch (error) {
      if (token !== entryRelsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelationshipsError(error);
      setEntryRelationships([]);
      setEntryChapterRelationships([]);
    } finally {
      if (token === entryRelsTokenRef.current) {
        setRelationshipsLoading(false);
      }
    }
  }, []);

  const refreshEntrySuggestions = useCallback(async (entryId: string) => {
    const token = ++entrySuggestionsTokenRef.current;
    setSuggestionsLoading(true);
    setSuggestionsError(null);
    try {
      const rows = await recomputeEntryRelationshipSuggestions(entryId);
      if (token !== entrySuggestionsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setSuggestions(rows);
    } catch (error) {
      if (token !== entrySuggestionsTokenRef.current) {
        return;
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setSuggestionsError(error);
      setSuggestions([]);
    } finally {
      if (token === entrySuggestionsTokenRef.current) {
        setSuggestionsLoading(false);
      }
    }
  }, []);

  const loadDialogChapters = useCallback(async () => {
    const token = ++dialogChaptersTokenRef.current;
    setDialogChaptersLoading(true);
    setDialogChaptersError(null);
    try {
      const rows = await listChapters(project.id);
      if (token !== dialogChaptersTokenRef.current) {
        return;
      }
      setDialogChapters(rows);
    } catch (error) {
      if (token !== dialogChaptersTokenRef.current) {
        return;
      }
      setDialogChaptersError(error);
      setDialogChapters([]);
    } finally {
      if (token === dialogChaptersTokenRef.current) {
        setDialogChaptersLoading(false);
      }
    }
  }, [project.id]);

  const loadDialogEntries = useCallback(async () => {
    const token = ++dialogEntriesTokenRef.current;
    setDialogEntriesLoading(true);
    setDialogEntriesError(null);
    try {
      const rows = await listKnowledgeEntries({ projectId: project.id });
      if (token !== dialogEntriesTokenRef.current) {
        return;
      }
      setDialogEntries(rows);
    } catch (error) {
      if (token !== dialogEntriesTokenRef.current) {
        return;
      }
      setDialogEntriesError(error);
      setDialogEntries([]);
    } finally {
      if (token === dialogEntriesTokenRef.current) {
        setDialogEntriesLoading(false);
      }
    }
  }, [project.id]);

  useEffect(() => {
    // Project changed: reset panes and reload types/tags/entries.
    typesTokenRef.current += 1;
    tagsTokenRef.current += 1;
    entriesTokenRef.current += 1;
    entryTokenRef.current += 1;
    entryTagsTokenRef.current += 1;
    entryRelsTokenRef.current += 1;
    dialogChaptersTokenRef.current += 1;
    dialogEntriesTokenRef.current += 1;
    setSelectedTypeId("all");
    setSelectedTagId("all");
    setTags([]);
    setEntries([]);
    setDialogChapters([]);
    setDialogEntries([]);
    clearSelection();
    setActionError(null);
    setTagDialog({ kind: "closed" });
    setTagDialogError(null);
    setRelDialog({ kind: "closed" });
    setRelDialogError(null);
    const targetEntryId = initialEntryIdRef.current;
    void (async () => {
      await refreshTypes();
      await refreshTags();
      await refreshEntries("all", "all");
      if (!targetEntryId || initialEntryIdRef.current !== targetEntryId) {
        return;
      }
      setSelectedEntryId(targetEntryId);
      onInitialEntryAppliedRef.current?.();
    })();
  }, [project.id, clearSelection, refreshTypes, refreshTags, refreshEntries]);

  useEffect(() => {
    return subscribeAgentDataChanged((detail) => {
      if (
        detail.projectId != null &&
        detail.projectId !== "" &&
        detail.projectId !== project.id
      ) {
        return;
      }
      void (async () => {
        await refreshTypes();
        await refreshTags();
        await refreshEntries(
          selectedTypeIdRef.current,
          selectedTagIdRef.current,
        );
        const entryId = selectedEntryIdRef.current;
        if (entryId) {
          await refreshEntryTags(entryId);
          await refreshEntryRelationships(entryId);
          // Force selected entry body/metadata reload (list refresh alone is stale).
          try {
            const entry = await getKnowledgeEntry(entryId);
            if (
              selectedEntryIdRef.current === entryId &&
              entry.project_id === project.id
            ) {
              applyLoadedEntry(entry);
            }
          } catch {
            // Keep current draft; list refresh already ran.
          }
        }
        bumpGraphRefresh();
      })();
    });
  }, [
    project.id,
    refreshTypes,
    refreshTags,
    refreshEntries,
    refreshEntryTags,
    refreshEntryRelationships,
    applyLoadedEntry,
    bumpGraphRefresh,
  ]);

  useEffect(() => {
    // Deep-link while already in this project workspace.
    if (!initialEntryId) {
      return;
    }
    setSelectedTypeId("all");
    setSelectedTagId("all");
    const targetEntryId = initialEntryId;
    void (async () => {
      await refreshEntries("all", "all");
      if (initialEntryIdRef.current !== targetEntryId) {
        return;
      }
      setSelectedEntryId(targetEntryId);
      onInitialEntryAppliedRef.current?.();
    })();
  }, [initialEntryId, refreshEntries]);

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
          setEntryError({ kind: "mismatch" });
          setLoadedEntry(null);
          setDraft(null);
          setCustomFieldsBaseline({});
          setSchemaKeys([]);
          setCustomFieldsBlockedReason(null);
          return;
        }
        applyLoadedEntry(entry);
      } catch (error) {
        if (token !== entryTokenRef.current) {
          return;
        }
        setEntryError({ kind: "invoke", error });
        setLoadedEntry(null);
        setDraft(null);
        setCustomFieldsBaseline({});
        setSchemaKeys([]);
        setCustomFieldsBlockedReason(null);
      } finally {
        if (token === entryTokenRef.current) {
          setEntryLoading(false);
        }
      }
    })();
  }, [selectedEntryId, project.id, applyLoadedEntry]);

  // Types may arrive after an entry load; retry custom-fields init without wiping body draft edits.
  useEffect(() => {
    const entry = loadedEntryRef.current;
    if (!entry || types.length === 0) {
      return;
    }
    if (customFieldsBlockedReasonRef.current === null) {
      return;
    }
    if (dirtyRef.current) {
      return;
    }
    const next = loadEntryCustomFieldsState(entry, types);
    if (!next.ok) {
      setCustomFieldsBlockedReason(next.reason);
      return;
    }
    setCustomFieldsBaseline(next.baseline);
    setSchemaKeys(next.schemaKeys);
    setCustomFieldsBlockedReason(null);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            customFieldsDraft: next.draft,
          }
        : prev,
    );
  }, [types]);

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

  useEffect(() => {
    if (!selectedEntryId) {
      entryRelsTokenRef.current += 1;
      setEntryRelationships([]);
      setEntryChapterRelationships([]);
      setRelationshipsError(null);
      setRelationshipsLoading(false);
      return;
    }
    void refreshEntryRelationships(selectedEntryId);
  }, [selectedEntryId, project.id, refreshEntryRelationships]);

  useEffect(() => {
    if (!selectedEntryId) {
      entrySuggestionsTokenRef.current += 1;
      setSuggestions([]);
      setSuggestionsError(null);
      setSuggestionsLoading(false);
      return;
    }
    void refreshEntrySuggestions(selectedEntryId);
  }, [selectedEntryId, project.id, refreshEntrySuggestions]);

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
          schema: values.schema,
        });
      } else if (typeDialog.kind === "edit") {
        await updateCustomKnowledgeType({
          id: typeDialog.type.id,
          name: values.name,
          description: values.description,
          schema: values.schema,
        });
      }
      setTypeDialog({ kind: "closed" });
      await refreshTypes();
    } catch (error) {
      setTypeDialogError(error);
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
      setTagDialogError(error);
    } finally {
      setTagDialogBusy(false);
    }
  }

  async function handleDeleteTag(tag: Tag) {
    if (!projectWritable || tagDeleteConfirm.kind === "open" || tagDeleteBusy) {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteTag(tag.id);
      const locale = getLocale();
      const entriesLabel =
        preview.entry_count === 1
          ? t("knowledge.tags.entryCountOne", locale)
          : t("knowledge.tags.entryCountMany", locale, {
              count: preview.entry_count,
            });
      const message =
        preview.entry_count > 0
          ? t("knowledge.tags.deleteConfirmUsed", locale, {
              name: preview.name,
              entries: entriesLabel,
            })
          : t("knowledge.tags.deleteConfirm", locale, { name: preview.name });
      setTagDeleteConfirm({ kind: "open", tag, message });
    } catch (error) {
      setActionError(error);
    }
  }

  async function confirmDeleteTag() {
    if (tagDeleteConfirm.kind !== "open" || tagDeleteBusy) {
      return;
    }
    const tag = tagDeleteConfirm.tag;
    setTagDeleteBusy(true);
    setActionError(null);
    try {
      await deleteTag(tag.id);
      setTagDeleteConfirm({ kind: "closed" });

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
      setActionError(error);
    } finally {
      setTagDeleteBusy(false);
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
      setEntryTagsError(error);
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
      setEntryTagsError(error);
    } finally {
      if (selectedEntryIdRef.current === entryId) {
        setEntryTagBusy(false);
      }
    }
  }

  async function handleDeleteType(type: KnowledgeType) {
    if (
      !projectWritable ||
      type.is_builtin ||
      typeDeleteConfirm.kind === "open" ||
      typeDeleteBusy
    ) {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteCustomKnowledgeType(type.id);
      const locale = getLocale();
      const message =
        preview.entry_count > 0
          ? t("knowledge.types.deleteConfirmWithEntries", locale, {
              name: type.name,
              count: preview.entry_count,
            })
          : t("knowledge.types.deleteConfirm", locale, { name: type.name });
      setTypeDeleteConfirm({ kind: "open", type, message });
    } catch (error) {
      setActionError(error);
    }
  }

  async function confirmDeleteType() {
    if (typeDeleteConfirm.kind !== "open" || typeDeleteBusy) {
      return;
    }
    const type = typeDeleteConfirm.type;
    setTypeDeleteBusy(true);
    setActionError(null);
    try {
      if (dirtyRef.current && loadedEntryRef.current?.type_id === type.id) {
        const allowed = await guardEntryLeave();
        if (!allowed) {
          return;
        }
      }
      await deleteCustomKnowledgeType(type.id);
      setTypeDeleteConfirm({ kind: "closed" });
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
      setActionError(error);
    } finally {
      setTypeDeleteBusy(false);
    }
  }

  async function openCreateEntryDialog() {
    if (!projectWritable) {
      return;
    }
    const allowed = await guardEntryLeave();
    if (!allowed) {
      return;
    }
    setEntryDialogError(null);
    setEntryDialog({ kind: "create" });
  }

  async function handleEntryCreate(values: KnowledgeEntryFormValues) {
    setEntryDialogBusy(true);
    setEntryDialogError(null);
    try {
      // Re-check in case the open draft became dirty while the dialog was open.
      const allowed = await guardEntryLeave();
      if (!allowed) {
        return;
      }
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
      setEntryDialogError(error);
    } finally {
      setEntryDialogBusy(false);
    }
  }

  async function requestDeleteEntry(id: string, fallbackName: string) {
    if (!projectWritable || entryDeleteConfirm.kind === "open") {
      return;
    }
    setActionError(null);
    try {
      const preview = await previewDeleteKnowledgeEntry(id);
      const entryName = preview.name || fallbackName;
      const locale = getLocale();
      const message =
        preview.relationship_count > 0
          ? t("knowledge.entries.deleteConfirmWithRelationships", locale, {
              name: entryName,
              count: preview.relationship_count,
            })
          : t("knowledge.entries.deleteConfirm", locale, { name: entryName });
      setEntryDeleteConfirm({ kind: "open", id, message });
    } catch (error) {
      setActionError(error);
    }
  }

  async function handleDeleteEntry() {
    if (!loadedEntry) {
      return;
    }
    await requestDeleteEntry(loadedEntry.id, loadedEntry.name);
  }

  async function confirmDeleteEntry() {
    if (entryDeleteConfirm.kind !== "open" || entryDeleteBusy) {
      return;
    }
    const id = entryDeleteConfirm.id;
    setEntryDeleteBusy(true);
    setActionError(null);
    try {
      await deleteKnowledgeEntry(id);
      setEntryDeleteConfirm({ kind: "closed" });
      if (selectedEntryIdRef.current === id) {
        clearSelection();
      }
      await refreshEntries(selectedTypeIdRef.current, selectedTagIdRef.current);
    } catch (error) {
      setActionError(error);
    } finally {
      setEntryDeleteBusy(false);
    }
  }

  function handleDraftChange(patch: Partial<KnowledgeEntryDraft>) {
    setDraft((prev) => {
      if (!prev) {
        return prev;
      }
      draftHistoryRef.current.pushBeforeChange(prev, cloneDraft);
      return { ...prev, ...patch };
    });
    setHistoryTick((tick) => tick + 1);
  }

  function undoDraft() {
    setDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return draftHistoryRef.current.undo(prev, cloneDraft) ?? prev;
    });
    setHistoryTick((tick) => tick + 1);
  }

  function redoDraft() {
    setDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return draftHistoryRef.current.redo(prev, cloneDraft) ?? prev;
    });
    setHistoryTick((tick) => tick + 1);
  }

  function getEditHistory(): TextEditHistoryControls | null {
    void historyTick;
    return {
      canUndo: draftHistoryRef.current.canUndo(),
      canRedo: draftHistoryRef.current.canRedo(),
      undo: undoDraft,
      redo: redoDraft,
    };
  }

  function openCreateEntryRelationship() {
    setRelDialogError(null);
    setDialogEntries([]);
    setDialogEntriesError(null);
    setRelDialog({ kind: "create-entry" });
    void loadDialogEntries();
  }

  function openCreateChapterRelationship() {
    setRelDialogError(null);
    setDialogChapters([]);
    setDialogChaptersError(null);
    setRelDialog({ kind: "create-chapter" });
    void loadDialogChapters();
  }

  function openEditRelationship(rows: RelationshipRow[]) {
    if (rows.length === 0) {
      return;
    }
    setRelDialogError(null);
    const first = rows[0];
    if (!first) {
      return;
    }
    if (first.kind === "entry") {
      setRelDialog({
        kind: "edit-entry",
        relationships: rows
          .filter((row): row is Extract<RelationshipRow, { kind: "entry" }> =>
            row.kind === "entry",
          )
          .map((row) => row.relationship),
      });
      return;
    }
    setRelDialog({
      kind: "edit-chapter",
      relationships: rows
        .filter((row): row is Extract<RelationshipRow, { kind: "chapter" }> =>
          row.kind === "chapter",
        )
        .map((row) => row.relationship),
    });
  }

  async function handleCreateEntryRelationship(
    values: CreateEntryRelationshipFormValues,
  ) {
    const entryId = selectedEntryIdRef.current;
    if (!projectWritable || !entryId) {
      return;
    }
    setRelDialogBusy(true);
    setRelDialogError(null);
    try {
      const sourceEntryId = values.currentIsSource
        ? entryId
        : values.counterpartEntryId;
      const targetEntryId = values.currentIsSource
        ? values.counterpartEntryId
        : entryId;
      await createEntryRelationship({
        sourceEntryId,
        targetEntryId,
        relationshipType: values.relationshipType,
        description: values.description,
      });
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialog({ kind: "closed" });
      await refreshEntryRelationships(entryId);
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialogError(error);
    } finally {
      setRelDialogBusy(false);
    }
  }

  async function handleCreateChapterRelationship(
    values: CreateChapterRelationshipFormValues,
  ) {
    const entryId = selectedEntryIdRef.current;
    if (!projectWritable || !entryId) {
      return;
    }
    setRelDialogBusy(true);
    setRelDialogError(null);
    try {
      await createChapterEntryRelationship({
        chapterId: values.chapterId,
        entryId,
        chapterIsSource: !values.currentIsSource,
        relationshipType: values.relationshipType,
        description: values.description,
      });
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialog({ kind: "closed" });
      await refreshEntryRelationships(entryId);
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialogError(error);
    } finally {
      setRelDialogBusy(false);
    }
  }

  async function handleEditRelationship(values: EditRelationshipFormValues) {
    const entryId = selectedEntryIdRef.current;
    if (!projectWritable || !entryId || relDialog.kind === "closed") {
      return;
    }
    if (relDialog.kind === "create-entry" || relDialog.kind === "create-chapter") {
      return;
    }
    setRelDialogBusy(true);
    setRelDialogError(null);
    try {
      if (relDialog.kind === "edit-entry") {
        for (const relationship of relDialog.relationships) {
          await updateRelationship({
            id: relationship.id,
            relationshipType: values.relationshipType,
            description: values.description,
          });
        }
      } else {
        for (const relationship of relDialog.relationships) {
          await updateChapterEntryRelationship({
            id: relationship.id,
            relationshipType: values.relationshipType,
            description: values.description,
          });
        }
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialog({ kind: "closed" });
      await refreshEntryRelationships(entryId);
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDialogError(error);
    } finally {
      setRelDialogBusy(false);
    }
  }

  function requestDeleteRelationship(rows: RelationshipRow[]) {
    if (!projectWritable || relationshipBusy || relDeleteBusy || rows.length === 0) {
      return;
    }
    const first = rows[0];
    if (!first) {
      return;
    }
    const counterpart =
      first.kind === "entry"
        ? first.relationship.direction === "outgoing"
          ? first.relationship.target_entry.name
          : first.relationship.source_entry.name
        : first.relationship.chapter.title;
    const locale = getLocale();
    const kindLabel =
      first.kind === "entry"
        ? t("knowledge.relationships.kind.entry", locale)
        : t("knowledge.relationships.kind.chapter", locale);
    const isMutual = rows.length > 1;
    const directionLabel = isMutual
      ? t("knowledge.relationships.mutual", locale)
      : first.relationship.direction === "outgoing"
        ? t("knowledge.relationships.outgoing", locale)
        : t("knowledge.relationships.incoming", locale);
    const typeLabel = isMutual
      ? rows
          .map((row) => row.relationship.relationship_type)
          .filter((type, index, all) => all.indexOf(type) === index)
          .join(" / ")
      : first.relationship.relationship_type;
    setRelDeleteConfirm({
      kind: "open",
      rows,
      message: t(
        isMutual
          ? "knowledge.relationships.deleteConfirmMutual"
          : "knowledge.relationships.deleteConfirm",
        locale,
        {
          direction: directionLabel,
          type: typeLabel,
          kind: kindLabel,
          name: counterpart,
        },
      ),
    });
  }

  async function confirmDeleteRelationship() {
    if (relDeleteConfirm.kind !== "open") {
      return;
    }
    const entryId = selectedEntryIdRef.current;
    const rows = relDeleteConfirm.rows;
    if (!projectWritable || !entryId) {
      setRelDeleteConfirm({ kind: "closed" });
      return;
    }
    setRelDeleteBusy(true);
    setRelationshipBusy(true);
    setRelationshipsError(null);
    try {
      for (const row of rows) {
        await deleteRelationship(row.relationship.id);
      }
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelDeleteConfirm({ kind: "closed" });
      await refreshEntryRelationships(entryId);
      await refreshEntrySuggestions(entryId);
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setRelationshipsError(error);
      setRelDeleteConfirm({ kind: "closed" });
    } finally {
      setRelDeleteBusy(false);
      if (selectedEntryIdRef.current === entryId) {
        setRelationshipBusy(false);
      }
    }
  }

  async function handleAcceptSuggestion(suggestionId: string) {
    const entryId = selectedEntryIdRef.current;
    if (!entryId || isEditorFrozen() || !projectWritable) {
      return;
    }
    setSuggestionBusy(true);
    setSuggestionsError(null);
    try {
      await acceptRelationshipSuggestion(suggestionId);
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      await Promise.all([
        refreshEntryRelationships(entryId),
        refreshEntrySuggestions(entryId),
      ]);
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setSuggestionsError(error);
    } finally {
      if (selectedEntryIdRef.current === entryId) {
        setSuggestionBusy(false);
      }
    }
  }

  async function handleDismissSuggestion(suggestionId: string) {
    const entryId = selectedEntryIdRef.current;
    if (!entryId || isEditorFrozen() || !projectWritable) {
      return;
    }
    setSuggestionBusy(true);
    setSuggestionsError(null);
    try {
      await dismissRelationshipSuggestion(suggestionId);
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setSuggestions((prev) => prev.filter((row) => row.id !== suggestionId));
      bumpGraphRefresh();
    } catch (error) {
      if (selectedEntryIdRef.current !== entryId) {
        return;
      }
      setSuggestionsError(error);
    } finally {
      if (selectedEntryIdRef.current === entryId) {
        setSuggestionBusy(false);
      }
    }
  }

  const selectedType = types.find((item) => item.id === selectedTypeId);
  const typeFilterLabel =
    selectedTypeId === "all"
      ? translate("knowledge.types.all")
      : selectedType
        ? knowledgeTypeDisplayName(selectedType)
        : translate("knowledge.types.selected");
  const tagFilterLabel =
    selectedTagId === "all"
      ? translate("knowledge.tags.all")
      : (tags.find((item) => item.id === selectedTagId)?.name ??
        translate("knowledge.tags.selected"));
  const filterLabel = `${typeFilterLabel} · ${tagFilterLabel}`;
  const availableTags = tags.filter(
    (tag) => !entryTags.some((entryTag) => entryTag.id === tag.id),
  );
  const counterpartEntries = dialogEntries.filter(
    (entry) => entry.id !== selectedEntryId,
  );
  const relationshipRows: RelationshipRow[] = [
    ...entryRelationships.map(
      (relationship): RelationshipRow => ({ kind: "entry", relationship }),
    ),
    ...entryChapterRelationships.map(
      (relationship): RelationshipRow => ({ kind: "chapter", relationship }),
    ),
  ].sort((left, right) => {
    const byCreated = left.relationship.created_at.localeCompare(
      right.relationship.created_at,
    );
    if (byCreated !== 0) {
      return byCreated;
    }
    return left.relationship.id.localeCompare(right.relationship.id);
  });

  const entryType = useMemo(() => {
    if (!loadedEntry) {
      return null;
    }
    return types.find((item) => item.id === loadedEntry.type_id) ?? null;
  }, [loadedEntry, types]);

  const entryTypeIsBuiltin = entryType?.is_builtin ?? false;

  const customFieldDefinitions = useMemo((): KnowledgeField[] => {
    if (!entryType || entryType.is_builtin || customFieldsBlockedReason) {
      return [];
    }
    const parsed = parseKnowledgeSchema(entryType.schema);
    if (!parsed.ok) {
      return [];
    }
    return parsed.fields;
  }, [entryType, customFieldsBlockedReason]);

  return (
    <div className="knowledge-workspace">
      <header className="knowledge-workspace__toolbar">
        <div className="knowledge-workspace__toolbar-start">
          <button
            type="button"
            className="button--ghost button--sm knowledge-workspace__back"
            disabled={leaving}
            onClick={() => void handleBack()}
          >
            <Icon name="arrowLeft" size={14} />
            {translate("knowledge.workspace.back")}
          </button>
          <h2 className="knowledge-workspace__title">{project.name}</h2>
          <span className="status-chip" data-status={project.status}>
            {formatProjectStatus(project.status)}
          </span>
          {project.description ? (
            <span
              className="knowledge-workspace__meta"
              title={project.description}
            >
              {project.description}
            </span>
          ) : null}
        </div>
        <div className="knowledge-workspace__toolbar-end">
          <button
            type="button"
            className={
              filtersOpen
                ? "icon-button knowledge-workspace__pane-toggle is-active"
                : "icon-button knowledge-workspace__pane-toggle"
            }
            aria-pressed={filtersOpen}
            aria-label={
              filtersOpen
                ? translate("knowledge.workspace.hideFilters")
                : translate("knowledge.workspace.showFilters")
            }
            title={
              filtersOpen
                ? translate("knowledge.workspace.hideFilters")
                : translate("knowledge.workspace.showFilters")
            }
            onClick={toggleFilters}
          >
            <Icon name="knowledge" size={16} />
          </button>
          <button
            type="button"
            className={
              entriesOpen
                ? "icon-button knowledge-workspace__pane-toggle is-active"
                : "icon-button knowledge-workspace__pane-toggle"
            }
            aria-pressed={entriesOpen}
            aria-label={
              entriesOpen
                ? translate("knowledge.workspace.hideEntries")
                : translate("knowledge.workspace.showEntries")
            }
            title={
              entriesOpen
                ? translate("knowledge.workspace.hideEntries")
                : translate("knowledge.workspace.showEntries")
            }
            onClick={toggleEntries}
          >
            <Icon name="writing" size={16} />
          </button>
          <button
            type="button"
            className={
              detailOpen
                ? "icon-button knowledge-workspace__pane-toggle is-active"
                : "icon-button knowledge-workspace__pane-toggle"
            }
            aria-pressed={detailOpen}
            aria-label={
              detailOpen
                ? translate("knowledge.workspace.hideDetail")
                : translate("knowledge.workspace.showDetail")
            }
            title={
              detailOpen
                ? translate("knowledge.workspace.hideDetail")
                : translate("knowledge.workspace.showDetail")
            }
            onClick={toggleDetail}
          >
            <Icon name="panel" size={16} />
          </button>
          <button
            type="button"
            className={
              graphOpen
                ? "icon-button knowledge-workspace__pane-toggle is-active"
                : "icon-button knowledge-workspace__pane-toggle"
            }
            aria-pressed={graphOpen}
            aria-label={
              graphOpen
                ? translate("knowledge.workspace.hideGraph")
                : translate("knowledge.workspace.showGraph")
            }
            title={
              graphOpen
                ? translate("knowledge.workspace.hideGraph")
                : translate("knowledge.workspace.showGraph")
            }
            onClick={toggleGraph}
          >
            <Icon name="graph" size={16} />
          </button>
        </div>
      </header>

      {actionError != null ? (
        <p className="status status--error banner-error">
          {translate("errors.generic")}
        </p>
      ) : null}

      <WritingSplitLayout
        key={layoutEpoch}
        storageKey={KNOWLEDGE_SPLIT_WIDTHS_KEY}
        defaultLeftPx={220}
        defaultRightPx={360}
        defaultFarRightPx={360}
        minLeftPx={180}
        minRightPx={280}
        minFarRightPx={280}
        minCenterPx={240}
        leftCollapsed={!filtersOpen}
        centerCollapsed={!entriesOpen}
        rightCollapsed={!detailOpen}
        farRightCollapsed={!graphOpen}
        resizeLeftLabel={translate("knowledge.split.resizeFilters")}
        resizeRightLabel={translate("knowledge.split.resizeDetail")}
        resizeFarRightLabel={translate("knowledge.split.resizeGraph")}
        left={
          <div className="knowledge-workspace__rail">
            <KnowledgeTypeList
              types={types}
              selectedTypeId={selectedTypeId}
              projectWritable={projectWritable}
              loading={typesLoading}
              error={typesError != null ? translate("errors.generic") : null}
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
              error={tagsError != null ? translate("errors.generic") : null}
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
        }
        center={
          <KnowledgeEntryList
            entries={entries}
            selectedEntryId={selectedEntryId}
            projectWritable={projectWritable}
            loading={entriesLoading}
            error={entriesError != null ? translate("errors.generic") : null}
            filterLabel={filterLabel}
            onSelect={(id) => void handleSelectEntry(id)}
            onCreate={() => void openCreateEntryDialog()}
            onDeleteEntry={(entry) =>
              void requestDeleteEntry(entry.id, entry.name)
            }
          />
        }
        right={
          <KnowledgeEntryDetail
            hasSelection={selectedEntryId !== null}
            draft={draft}
            dirty={dirty}
            loading={entryLoading}
            saving={saving}
            error={formatEntryUiError(entryError, customFieldsBlockedReason)}
            customFieldsBlockedReason={customFieldsBlockedReason}
            customFieldDefinitions={customFieldDefinitions}
            entryTypeIsBuiltin={entryTypeIsBuiltin}
            projectWritable={projectWritable}
            editorFrozen={editorFrozen}
            entryTags={entryTags}
            availableTags={availableTags}
            entryTagsLoading={entryTagsLoading}
            entryTagsError={
              entryTagsError != null ? translate("errors.generic") : null
            }
            entryTagBusy={entryTagBusy}
            relationshipRows={relationshipRows}
            relationshipsLoading={relationshipsLoading}
            relationshipsError={
              relationshipsError != null ? translate("errors.generic") : null
            }
            relationshipBusy={relationshipBusy}
            suggestions={suggestions}
            suggestionsLoading={suggestionsLoading}
            suggestionsError={
              suggestionsError != null ? translate("errors.generic") : null
            }
            suggestionBusy={suggestionBusy}
            getEditHistory={getEditHistory}
            onChange={handleDraftChange}
            onSave={() => void flushSave()}
            onDelete={() => void handleDeleteEntry()}
            onAttachTag={(tagId) => void handleAttachTag(tagId)}
            onDetachTag={(tagId) => void handleDetachTag(tagId)}
            onAddEntryRelationship={openCreateEntryRelationship}
            onAddChapterRelationship={openCreateChapterRelationship}
            onEditRelationship={openEditRelationship}
            onDeleteRelationship={requestDeleteRelationship}
            onOpenEntry={openEntryFromGraph}
            onAcceptSuggestion={(id) => void handleAcceptSuggestion(id)}
            onDismissSuggestion={(id) => void handleDismissSuggestion(id)}
          />
        }
        farRight={
          <RelationshipGraphPanel
            projectId={project.id}
            focusEntryId={selectedEntryId}
            onOpenEntry={openEntryFromGraph}
            refreshToken={graphRefreshToken}
          />
        }
      />

      {typeDialog.kind !== "closed" ? (
        <KnowledgeTypeFormDialog
          mode={typeDialog.kind === "create" ? "create" : "edit"}
          initial={typeDialog.kind === "edit" ? typeDialog.type : null}
          busy={typeDialogBusy}
          error={typeDialogError != null ? translate("errors.generic") : null}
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
          error={tagDialogError != null ? translate("errors.generic") : null}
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
          error={entryDialogError != null ? translate("errors.generic") : null}
          onClose={() => {
            if (!entryDialogBusy) {
              setEntryDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleEntryCreate}
        />
      ) : null}

      {entryDeleteConfirm.kind === "open" ? (
        <ConfirmDialog
          title={translate("knowledge.entries.deleteTitle")}
          message={entryDeleteConfirm.message}
          confirmLabel={
            entryDeleteBusy
              ? translate("knowledge.entries.deleting")
              : translate("common.delete")
          }
          busy={entryDeleteBusy}
          danger
          onCancel={() => {
            if (!entryDeleteBusy) {
              setEntryDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void confirmDeleteEntry()}
        />
      ) : null}

      {typeDeleteConfirm.kind === "open" ? (
        <ConfirmDialog
          title={translate("knowledge.types.deleteTitle")}
          message={typeDeleteConfirm.message}
          confirmLabel={translate("common.delete")}
          busy={typeDeleteBusy}
          danger
          onCancel={() => {
            if (!typeDeleteBusy) {
              setTypeDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void confirmDeleteType()}
        />
      ) : null}

      {tagDeleteConfirm.kind === "open" ? (
        <ConfirmDialog
          title={translate("knowledge.tags.deleteTitle")}
          message={tagDeleteConfirm.message}
          confirmLabel={translate("common.delete")}
          busy={tagDeleteBusy}
          danger
          onCancel={() => {
            if (!tagDeleteBusy) {
              setTagDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void confirmDeleteTag()}
        />
      ) : null}

      {relDeleteConfirm.kind === "open" ? (
        <ConfirmDialog
          title={translate("knowledge.relationships.deleteTitle")}
          message={relDeleteConfirm.message}
          confirmLabel={translate("common.delete")}
          busy={relDeleteBusy}
          danger
          onCancel={() => {
            if (!relDeleteBusy) {
              setRelDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void confirmDeleteRelationship()}
        />
      ) : null}

      {relDialog.kind === "create-entry" ? (
        <KnowledgeRelationshipFormDialog
          mode="create-entry"
          counterpartEntries={counterpartEntries}
          entriesLoading={dialogEntriesLoading}
          entriesError={dialogEntriesError != null ? translate("errors.generic") : null}
          busy={relDialogBusy}
          error={relDialogError != null ? translate("errors.generic") : null}
          onClose={() => {
            if (!relDialogBusy) {
              setRelDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleCreateEntryRelationship}
        />
      ) : null}

      {relDialog.kind === "create-chapter" ? (
        <KnowledgeRelationshipFormDialog
          mode="create-chapter"
          chapters={dialogChapters}
          chaptersLoading={dialogChaptersLoading}
          chaptersError={dialogChaptersError != null ? translate("errors.generic") : null}
          busy={relDialogBusy}
          error={relDialogError != null ? translate("errors.generic") : null}
          onClose={() => {
            if (!relDialogBusy) {
              setRelDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleCreateChapterRelationship}
        />
      ) : null}

      {relDialog.kind === "edit-entry" || relDialog.kind === "edit-chapter" ? (
        <KnowledgeRelationshipFormDialog
          mode="edit"
          initialType={
            relDialog.relationships[0]?.relationship_type ?? ""
          }
          initialDescription={
            relDialog.relationships[0]?.description ?? ""
          }
          busy={relDialogBusy}
          error={relDialogError != null ? translate("errors.generic") : null}
          onClose={() => {
            if (!relDialogBusy) {
              setRelDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleEditRelationship}
        />
      ) : null}

    </div>
  );
}

function formatEntryUiError(
  error: EntryUiError,
  blocked: CustomFieldsBlockReason | null,
): string | null {
  if (error == null) {
    return null;
  }
  const locale = getLocale();
  switch (error.kind) {
    case "nameRequired":
      return t("knowledge.entries.nameRequired", locale);
    case "mismatch":
      return t("knowledge.entries.mismatch", locale);
    case "unsafeSave":
      return t("knowledge.entries.unsafeSave", locale, {
        reason: blocked
          ? formatCustomFieldsBlockReason(blocked, locale)
          : t("knowledge.schema.generic", locale),
      });
    case "invoke":
      return t("errors.generic", locale);
  }
}
