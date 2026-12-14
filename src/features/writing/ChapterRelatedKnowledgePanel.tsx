import { useCallback, useEffect, useRef, useState } from "react";
import {
  shouldReloadOpenProjectSurface,
  subscribeAgentDataChanged,
} from "../agent/agentDataChanged";
import { getLocale, t, useT } from "../../i18n";
import { listKnowledgeEntries } from "../../services/knowledgeEntries";
import { listKnowledgeTypes } from "../../services/knowledgeTypes";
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

function directionLabel(direction: RelationshipDirection): string {
  const locale = getLocale();
  return direction === "outgoing"
    ? t("writing.related.outgoing", locale)
    : t("writing.related.incoming", locale);
}

function formatPanelError(): string {
  return t("errors.generic", getLocale());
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

  const [types, setTypes] = useState<KnowledgeType[]>([]);
  const [typesError, setTypesError] = useState<string | null>(null);

  const [relDialog, setRelDialog] = useState<RelDialogState>({ kind: "closed" });
  const [relDialogBusy, setRelDialogBusy] = useState(false);
  const [relDialogError, setRelDialogError] = useState<string | null>(null);

  const [dialogEntries, setDialogEntries] = useState<KnowledgeEntrySummary[]>(
    [],
  );
  const [dialogEntriesLoading, setDialogEntriesLoading] = useState(false);
  const [dialogEntriesError, setDialogEntriesError] = useState<string | null>(
    null,
  );

  const typesTokenRef = useRef(0);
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
      if (!change.shouldLoadRelationships) {
        setRelationships([]);
        setLoading(false);
        return;
      }
    } else if (!chapterId) {
      setRelationships([]);
      setLoading(false);
      return;
    }

    if (chapterId) {
      void refreshRelationships(chapterId);
    }
  }, [chapterId, projectId, refreshRelationships]);

  useEffect(() => {
    return subscribeAgentDataChanged((detail) => {
      if (!shouldReloadOpenProjectSurface(detail, projectId)) {
        return;
      }
      if (!chapterId) {
        return;
      }
      void refreshRelationships(chapterId);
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
  }, [chapterId, projectId, refreshRelationships]);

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

  async function handleDelete(relationship: ChapterEntryRelationshipView) {
    const gate = gateRef.current;
    const id = gate.currentChapterId();
    if (readOnly || !id) {
      return;
    }
    const confirmed = window.confirm(
      t("writing.related.deleteConfirm", getLocale(), {
        direction: directionLabel(relationship.direction),
        type: relationship.relationship_type,
        name: relationship.entry.name,
      }),
    );
    if (!confirmed) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteRelationship(relationship.id);
      if (!gate.matchesChapter(id)) {
        return;
      }
      await refreshRelationships(id);
    } catch {
      if (!gate.matchesChapter(id)) {
        return;
      }
      setError(formatPanelError());
    } finally {
      if (gate.matchesChapter(id)) {
        setBusy(false);
      }
    }
  }

  if (!chapterId) {
    return (
      <div className="chapter-related-knowledge">
        <p className="tree-empty">
          {translate("writing.related.selectChapter")}
        </p>
      </div>
    );
  }

  return (
    <div className="chapter-related-knowledge">
      <div
        className="knowledge-entry-relationships"
        aria-label={translate("writing.related.aria")}
      >
        {typesError ? (
          <p className="status status--error">{typesError}</p>
        ) : null}
        {loading ? (
          <p className="status">{translate("writing.related.loading")}</p>
        ) : null}
        {error ? <p className="status status--error">{error}</p> : null}

        {!loading && relationships.length === 0 ? (
          <p className="tree-empty">{translate("writing.related.empty")}</p>
        ) : null}

        {!loading && relationships.length > 0 ? (
          <ul className="knowledge-entry-relationships__list">
            {relationships.map((rel) => (
              <li
                key={rel.id}
                className="knowledge-entry-relationships__row"
              >
                <div className="knowledge-entry-relationships__meta">
                  <span className="knowledge-entry-relationships__direction">
                    {directionLabel(rel.direction)}
                  </span>
                  <button
                    type="button"
                    className="linkish knowledge-entry-relationships__counterpart"
                    onClick={() => onOpenEntry(rel.entry.id)}
                  >
                    {typeNameById(rel.entry.type_id)}: {rel.entry.name}
                  </button>
                  <span className="knowledge-entry-relationships__type">
                    {rel.relationship_type}
                  </span>
                  {rel.description ? (
                    <span className="knowledge-entry-relationships__description">
                      {rel.description}
                    </span>
                  ) : null}
                </div>
                {!readOnly ? (
                  <div className="knowledge-entry-relationships__actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEdit(rel)}
                    >
                      {translate("common.edit")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(rel)}
                    >
                      {translate("common.delete")}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {!readOnly ? (
          <div className="knowledge-entry-relationships__add">
            <button type="button" disabled={busy} onClick={openCreate}>
              {translate("writing.related.add")}
            </button>
          </div>
        ) : null}
      </div>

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
    </div>
  );
}
