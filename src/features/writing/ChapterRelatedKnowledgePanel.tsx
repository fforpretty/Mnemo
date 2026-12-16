import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import {
  shouldReloadOpenProjectSurface,
  subscribeAgentDataChanged,
} from "../agent/agentDataChanged";
import { getLocale, t, useT } from "../../i18n";
import { listKnowledgeEntries } from "../../services/knowledgeEntries";
import { listKnowledgeTypes } from "../../services/knowledgeTypes";
import {
  acceptRelationshipSuggestion,
  dismissRelationshipSuggestion,
  recomputeChapterRelationshipSuggestions,
} from "../../services/relationshipSuggestions";
import {
  createChapterEntryRelationship,
  deleteRelationship,
  listChapterRelationships,
  updateChapterEntryRelationship,
} from "../../services/relationships";
import type { KnowledgeEntrySummary } from "../../types/knowledgeEntry";
import type { KnowledgeType } from "../../types/knowledgeType";
import type {
  ChapterEntryRelationshipView,
  RelationshipDirection,
} from "../../types/relationship";
import type { RelationshipSuggestionView } from "../../types/relationshipSuggestion";
import {
  KnowledgeRelationshipFormDialog,
  type CreateFromChapterRelationshipFormValues,
  type EditRelationshipFormValues,
} from "../knowledge/KnowledgeRelationshipFormDialog";
import { createChapterRelatedKnowledgeGate } from "./chapterRelatedKnowledgeGate";

type ChapterRelatedKnowledgePanelProps = {
  projectId: string;
  chapterId: string | null;
  projectWritable: boolean;
  editorFrozen: boolean;
  onOpenEntry: (entryId: string) => void;
};

type RelDialogState =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; relationship: ChapterEntryRelationshipView };

type DeleteConfirmState =
  | { kind: "closed" }
  | { kind: "open"; relationship: ChapterEntryRelationshipView; message: string };

function directionLabel(direction: RelationshipDirection): string {
  const locale = getLocale();
  return direction === "outgoing"
    ? t("writing.related.outgoing", locale)
    : t("writing.related.incoming", locale);
}

function formatPanelError(): string {
  return t("errors.generic", getLocale());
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
    default:
      return translate("knowledge.suggestions.reason.fallback", {
        code: suggestion.reason_code,
      });
  }
}

function clearDialogTempState(setters: {
  setRelDialog: (value: RelDialogState) => void;
  setRelDialogBusy: (value: boolean) => void;
  setRelDialogError: (value: string | null) => void;
  setDialogEntries: (value: KnowledgeEntrySummary[]) => void;
  setDialogEntriesLoading: (value: boolean) => void;
  setDialogEntriesError: (value: string | null) => void;
  setBusy: (value: boolean) => void;
}) {
  setters.setRelDialog({ kind: "closed" });
  setters.setRelDialogBusy(false);
  setters.setRelDialogError(null);
  setters.setDialogEntries([]);
  setters.setDialogEntriesLoading(false);
  setters.setDialogEntriesError(null);
  setters.setBusy(false);
}

export function ChapterRelatedKnowledgePanel({
  projectId,
  chapterId,
  projectWritable,
  editorFrozen,
  onOpenEntry,
}: ChapterRelatedKnowledgePanelProps) {
  const translate = useT();
  const [relationships, setRelationships] = useState<
    ChapterEntryRelationshipView[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [suggestions, setSuggestions] = useState<RelationshipSuggestionView[]>(
    [],
  );
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionBusy, setSuggestionBusy] = useState(false);

  const [types, setTypes] = useState<KnowledgeType[]>([]);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [relDialog, setRelDialog] = useState<RelDialogState>({ kind: "closed" });
  const [relDialogBusy, setRelDialogBusy] = useState(false);
  const [relDialogError, setRelDialogError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState>({
    kind: "closed",
  });
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [dialogEntries, setDialogEntries] = useState<KnowledgeEntrySummary[]>(
    [],
  );
  const [dialogEntriesLoading, setDialogEntriesLoading] = useState(false);
  const [dialogEntriesError, setDialogEntriesError] = useState<string | null>(
    null,
  );

  const typesTokenRef = useRef(0);
  const suggestionsTokenRef = useRef(0);
  const gateRef = useRef(createChapterRelatedKnowledgeGate(chapterId));

  const readOnly = !projectWritable || editorFrozen;

  const typeNameById = useCallback(
    (typeId: string) =>
      types.find((type) => type.id === typeId)?.name ??
      translate("writing.related.unknownType"),
    [types, translate],
  );

  const refreshRelationships = useCallback(async (id: string) => {
    const gate = gateRef.current;
    const token = gate.beginRelationshipsLoad();
    setLoading(true);
    setError(null);
    try {
      const rows = await listChapterRelationships(id);
      if (
        !gate.isRelationshipsTokenCurrent(token) ||
        !gate.matchesChapter(id)
      ) {
        return;
      }
      setRelationships(rows);
    } catch (err) {
      if (
        !gate.isRelationshipsTokenCurrent(token) ||
        !gate.matchesChapter(id)
      ) {
        return;
      }
      setError(formatPanelError());
      setRelationships([]);
    } finally {
      if (
        gate.isRelationshipsTokenCurrent(token) &&
        gate.matchesChapter(id)
      ) {
        setLoading(false);
      }
    }
  }, []);

  const refreshSuggestions = useCallback(async (id: string) => {
    const gate = gateRef.current;
    const token = ++suggestionsTokenRef.current;
    setSuggestionsLoading(true);
    setSuggestionsError(null);
    try {
      const rows = await recomputeChapterRelationshipSuggestions(id);
      if (token !== suggestionsTokenRef.current || !gate.matchesChapter(id)) {
        return;
      }
      setSuggestions(rows);
    } catch {
      if (token !== suggestionsTokenRef.current || !gate.matchesChapter(id)) {
        return;
      }
      setSuggestionsError(formatPanelError());
      setSuggestions([]);
    } finally {
      if (token === suggestionsTokenRef.current && gate.matchesChapter(id)) {
        setSuggestionsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const token = ++typesTokenRef.current;
    setTypesError(null);
    void (async () => {
      try {
        const rows = await listKnowledgeTypes(projectId);
        if (token !== typesTokenRef.current) {
          return;
        }
        setTypes(rows);
      } catch (err) {
        if (token !== typesTokenRef.current) {
          return;
        }
        setTypesError(formatPanelError());
        setTypes([]);
      }
    })();
  }, [projectId]);

  useEffect(() => {
    const change = gateRef.current.setChapterId(chapterId);
    if (change.changed) {
      if (change.shouldCloseDialog || change.shouldClearDialogTemp) {
        clearDialogTempState({
          setRelDialog,
          setRelDialogBusy,
          setRelDialogError,
          setDialogEntries,
          setDialogEntriesLoading,
          setDialogEntriesError,
          setBusy,
        });
      }
      setError(null);
      setSuggestionsError(null);
      setSuggestionBusy(false);
      if (!change.shouldLoadRelationships) {
        setRelationships([]);
        setSuggestions([]);
        setLoading(false);
        setSuggestionsLoading(false);
        return;
      }
    } else if (!chapterId) {
      setRelationships([]);
      setSuggestions([]);
      setLoading(false);
      setSuggestionsLoading(false);
      return;
    }

    if (chapterId) {
      void refreshRelationships(chapterId);
      void refreshSuggestions(chapterId);
    }
  }, [chapterId, projectId, refreshRelationships, refreshSuggestions]);

  useEffect(() => {
    return subscribeAgentDataChanged((detail) => {
      if (!shouldReloadOpenProjectSurface(detail, projectId)) {
        return;
      }
      if (!chapterId) {
        return;
      }
      void refreshRelationships(chapterId);
      void refreshSuggestions(chapterId);
      const token = ++typesTokenRef.current;
      void listKnowledgeTypes(projectId)
        .then((rows) => {
          if (token === typesTokenRef.current) {
            setTypes(rows);
          }
        })
        .catch(() => {
          if (token === typesTokenRef.current) {
            setTypesError(formatPanelError());
          }
        });
    });
  }, [chapterId, projectId, refreshRelationships, refreshSuggestions]);

  function openCreate() {
    setRelDialogError(null);
    setDialogEntries([]);
    setDialogEntriesError(null);
    setRelDialog({ kind: "create" });
    const gate = gateRef.current;
    const token = gate.beginDialogEntriesLoad();
    const snapshotChapterId = gate.currentChapterId();
    setDialogEntriesLoading(true);
    void (async () => {
      try {
        const rows = await listKnowledgeEntries({ projectId });
        if (
          !gate.isDialogEntriesTokenCurrent(token) ||
          snapshotChapterId === null ||
          !gate.matchesChapter(snapshotChapterId)
        ) {
          return;
        }
        setDialogEntries(rows);
      } catch (err) {
        if (
          !gate.isDialogEntriesTokenCurrent(token) ||
          snapshotChapterId === null ||
          !gate.matchesChapter(snapshotChapterId)
        ) {
          return;
        }
        setDialogEntriesError(formatPanelError());
        setDialogEntries([]);
      } finally {
        if (
          gate.isDialogEntriesTokenCurrent(token) &&
          snapshotChapterId !== null &&
          gate.matchesChapter(snapshotChapterId)
        ) {
          setDialogEntriesLoading(false);
        }
      }
    })();
  }

  function openEdit(relationship: ChapterEntryRelationshipView) {
    setRelDialogError(null);
    setRelDialog({ kind: "edit", relationship });
  }

  async function handleCreate(values: CreateFromChapterRelationshipFormValues) {
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id) {
      return;
    }
    setRelDialogBusy(true);
    setRelDialogError(null);
    try {
      await createChapterEntryRelationship({
        chapterId: id,
        entryId: values.entryId,
        chapterIsSource: values.chapterIsSource,
        relationshipType: values.relationshipType,
        description: values.description,
      });
      if (!gate.matchesChapter(id)) {
        return;
      }
      setRelDialog({ kind: "closed" });
      await refreshRelationships(id);
      await refreshSuggestions(id);
    } catch (err) {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setRelDialogError(formatPanelError());
    } finally {
      if (gate.matchesChapter(id)) {
        setRelDialogBusy(false);
      }
    }
  }

  async function handleEdit(values: EditRelationshipFormValues) {
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id || relDialog.kind !== "edit") {
      return;
    }
    const relationshipId = relDialog.relationship.id;
    setRelDialogBusy(true);
    setRelDialogError(null);
    try {
      await updateChapterEntryRelationship({
        id: relationshipId,
        relationshipType: values.relationshipType,
        description: values.description,
      });
      if (!gate.matchesChapter(id)) {
        return;
      }
      setRelDialog({ kind: "closed" });
      await refreshRelationships(id);
    } catch (err) {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setRelDialogError(formatPanelError());
    } finally {
      if (gate.matchesChapter(id)) {
        setRelDialogBusy(false);
      }
    }
  }

  function requestDelete(relationship: ChapterEntryRelationshipView) {
    if (readOnly || busy || deleteBusy) {
      return;
    }
    setDeleteConfirm({
      kind: "open",
      relationship,
      message: t("writing.related.deleteConfirm", getLocale(), {
        direction: directionLabel(relationship.direction),
        type: relationship.relationship_type,
        name: relationship.entry.name,
      }),
    });
  }

  async function confirmDelete() {
    if (deleteConfirm.kind !== "open") {
      return;
    }
    const relationship = deleteConfirm.relationship;
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id) {
      setDeleteConfirm({ kind: "closed" });
      return;
    }
    setDeleteBusy(true);
    setBusy(true);
    setError(null);
    try {
      await deleteRelationship(relationship.id);
      if (!gate.matchesChapter(id)) {
        return;
      }
      setDeleteConfirm({ kind: "closed" });
      await refreshRelationships(id);
      await refreshSuggestions(id);
    } catch {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setError(formatPanelError());
      setDeleteConfirm({ kind: "closed" });
    } finally {
      setDeleteBusy(false);
      if (gate.matchesChapter(id)) {
        setBusy(false);
      }
    }
  }

  async function handleAcceptSuggestion(suggestionId: string) {
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id || suggestionBusy) {
      return;
    }
    setSuggestionBusy(true);
    setSuggestionsError(null);
    try {
      await acceptRelationshipSuggestion(suggestionId);
      if (!gate.matchesChapter(id)) {
        return;
      }
      await refreshRelationships(id);
      await refreshSuggestions(id);
    } catch {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setSuggestionsError(formatPanelError());
    } finally {
      if (gate.matchesChapter(id)) {
        setSuggestionBusy(false);
      }
    }
  }

  async function handleDismissSuggestion(suggestionId: string) {
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id || suggestionBusy) {
      return;
    }
    setSuggestionBusy(true);
    setSuggestionsError(null);
    try {
      await dismissRelationshipSuggestion(suggestionId);
      if (!gate.matchesChapter(id)) {
        return;
      }
      await refreshSuggestions(id);
    } catch {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setSuggestionsError(formatPanelError());
    } finally {
      if (gate.matchesChapter(id)) {
        setSuggestionBusy(false);
      }
    }
  }

  if (!chapterId) {
    return (
      <div className="chapter-related-knowledge">
        <p className="chapter-related-knowledge__empty">
          {translate("writing.related.selectChapter")}
        </p>
      </div>
    );
  }

  return (
    <div
      className="chapter-related-knowledge"
      aria-label={translate("writing.related.aria")}
    >
      {typesError ? (
        <p className="status status--error">{typesError}</p>
      ) : null}
      {loading ? (
        <p className="status">{translate("writing.related.loading")}</p>
      ) : null}
      {error ? <p className="status status--error">{error}</p> : null}

      <div className="chapter-related-knowledge__body">
        {!loading && relationships.length === 0 ? (
          <p className="chapter-related-knowledge__empty">
            {translate("writing.related.empty")}
          </p>
        ) : null}

        {!loading && relationships.length > 0 ? (
          <ul className="chapter-related-knowledge__list">
            {relationships.map((rel) => (
              <li key={rel.id} className="chapter-related-knowledge__item">
                <div className="chapter-related-knowledge__main">
                  <button
                    type="button"
                    className="chapter-related-knowledge__name"
                    onClick={() => onOpenEntry(rel.entry.id)}
                  >
                    {rel.entry.name}
                  </button>
                  <p className="chapter-related-knowledge__meta">
                    <span>{typeNameById(rel.entry.type_id)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rel.relationship_type}</span>
                    <span aria-hidden="true">·</span>
                    <span>{directionLabel(rel.direction)}</span>
                  </p>
                  {rel.description ? (
                    <p className="chapter-related-knowledge__note">
                      {rel.description}
                    </p>
                  ) : null}
                </div>
                {!readOnly ? (
                  <div className="chapter-related-knowledge__actions">
                    <button
                      type="button"
                      className="chapter-related-knowledge__icon-btn"
                      disabled={busy}
                      title={translate("common.edit")}
                      aria-label={translate("common.edit")}
                      onClick={() => openEdit(rel)}
                    >
                      <Icon name="pencil" size={14} />
                    </button>
                    <button
                      type="button"
                      className="chapter-related-knowledge__icon-btn"
                      disabled={busy}
                      title={translate("common.delete")}
                      aria-label={translate("common.delete")}
                      onClick={() => requestDelete(rel)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <div
          className="chapter-related-knowledge__suggestions"
          aria-label={translate("writing.related.suggestionsAria")}
        >
          <p className="chapter-related-knowledge__suggestions-title">
            {translate("writing.related.suggestionsTitle")}
          </p>
          {suggestionsLoading ? (
            <p className="status">
              {translate("writing.related.suggestionsLoading")}
            </p>
          ) : null}
          {suggestionsError ? (
            <p className="status status--error">{suggestionsError}</p>
          ) : null}
          {!suggestionsLoading && suggestions.length === 0 ? (
            <p className="chapter-related-knowledge__empty">
              {translate("writing.related.suggestionsEmpty")}
            </p>
          ) : null}
          {!suggestionsLoading && suggestions.length > 0 ? (
            <ul className="chapter-related-knowledge__suggestions-list">
              {suggestions.map((suggestion) => {
                const entry = suggestion.counterpart_entry;
                const label = entry?.name ?? "—";
                return (
                  <li
                    key={suggestion.id}
                    className="chapter-related-knowledge__suggestions-item"
                  >
                    <div className="chapter-related-knowledge__main">
                      {entry ? (
                        <button
                          type="button"
                          className="chapter-related-knowledge__name"
                          onClick={() => onOpenEntry(entry.id)}
                        >
                          {label}
                        </button>
                      ) : (
                        <p className="chapter-related-knowledge__name">
                          {label}
                        </p>
                      )}
                      <p className="chapter-related-knowledge__meta">
                        {formatSuggestionReason(suggestion, translate)}
                      </p>
                      <p className="chapter-related-knowledge__note">
                        {suggestion.suggested_type}
                      </p>
                    </div>
                    {!readOnly ? (
                      <div className="chapter-related-knowledge__suggestion-actions">
                        <button
                          type="button"
                          className="button--secondary"
                          disabled={busy || suggestionBusy}
                          onClick={() =>
                            void handleAcceptSuggestion(suggestion.id)
                          }
                        >
                          {translate("knowledge.suggestions.accept")}
                        </button>
                        <button
                          type="button"
                          disabled={busy || suggestionBusy}
                          onClick={() =>
                            void handleDismissSuggestion(suggestion.id)
                          }
                        >
                          {translate("knowledge.suggestions.dismiss")}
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

      {!readOnly ? (
        <button
          type="button"
          className="chapter-related-knowledge__add"
          disabled={busy}
          onClick={openCreate}
        >
          {translate("writing.related.add")}
        </button>
      ) : null}

      {relDialog.kind === "create" ? (
        <KnowledgeRelationshipFormDialog
          mode="create-from-chapter"
          entries={dialogEntries}
          entriesLoading={dialogEntriesLoading}
          entriesError={dialogEntriesError}
          busy={relDialogBusy}
          error={relDialogError}
          onClose={() => {
            if (!relDialogBusy) {
              setRelDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleCreate}
        />
      ) : null}

      {relDialog.kind === "edit" ? (
        <KnowledgeRelationshipFormDialog
          mode="edit"
          initialType={relDialog.relationship.relationship_type}
          initialDescription={relDialog.relationship.description}
          busy={relDialogBusy}
          error={relDialogError}
          onClose={() => {
            if (!relDialogBusy) {
              setRelDialog({ kind: "closed" });
            }
          }}
          onSubmit={handleEdit}
        />
      ) : null}

      {deleteConfirm.kind === "open" ? (
        <ConfirmDialog
          title={translate("writing.related.deleteTitle")}
          message={deleteConfirm.message}
          confirmLabel={translate("common.delete")}
          busy={deleteBusy}
          danger
          onCancel={() => {
            if (!deleteBusy) {
              setDeleteConfirm({ kind: "closed" });
            }
          }}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
    </div>
  );
}
