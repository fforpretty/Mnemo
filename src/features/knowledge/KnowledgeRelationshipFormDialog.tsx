import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
import type { ChapterSummary } from "../../types/chapter";
import type { KnowledgeEntrySummary } from "../../types/knowledgeEntry";

const EMPTY_ENTRIES: KnowledgeEntrySummary[] = [];
const EMPTY_CHAPTERS: ChapterSummary[] = [];

export type CreateEntryRelationshipFormValues = {
  counterpartEntryId: string;
  /** When true, current entry is source (outgoing). */
  currentIsSource: boolean;
  relationshipType: string;
  description: string;
};

export type CreateChapterRelationshipFormValues = {
  chapterId: string;
  /** When true, current entry is source (Entry→Chapter). */
  currentIsSource: boolean;
  relationshipType: string;
  description: string;
};

export type EditRelationshipFormValues = {
  relationshipType: string;
  description: string;
};

/** Create Chapter↔Entry from the chapter properties panel. */
export type CreateFromChapterRelationshipFormValues = {
  entryId: string;
  /** When true, chapter is source (Chapter→Entry). */
  chapterIsSource: boolean;
  relationshipType: string;
  description: string;
};

type CreateEntryProps = {
  mode: "create-entry";
  counterpartEntries: KnowledgeEntrySummary[];
  entriesLoading?: boolean;
  entriesError?: string | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: CreateEntryRelationshipFormValues) => void | Promise<void>;
};

type CreateChapterProps = {
  mode: "create-chapter";
  chapters: ChapterSummary[];
  chaptersLoading: boolean;
  chaptersError: string | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: CreateChapterRelationshipFormValues) => void | Promise<void>;
};

type CreateFromChapterProps = {
  mode: "create-from-chapter";
  entries: KnowledgeEntrySummary[];
  entriesLoading?: boolean;
  entriesError?: string | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (
    values: CreateFromChapterRelationshipFormValues,
  ) => void | Promise<void>;
};

type EditProps = {
  mode: "edit";
  initialType: string;
  initialDescription: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: EditRelationshipFormValues) => void | Promise<void>;
};

type KnowledgeRelationshipFormDialogProps =
  | CreateEntryProps
  | CreateChapterProps
  | CreateFromChapterProps
  | EditProps;

export function KnowledgeRelationshipFormDialog(
  props: KnowledgeRelationshipFormDialogProps,
) {
  const translate = useT();
  const titleId = useId();
  const busy = props.busy ?? false;
  const error = props.error ?? null;

  const [counterpartEntryId, setCounterpartEntryId] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [fromChapterEntryId, setFromChapterEntryId] = useState("");
  const [currentIsSource, setCurrentIsSource] = useState(true);
  const [chapterIsSource, setChapterIsSource] = useState(true);
  const [relationshipType, setRelationshipType] = useState("");
  const [description, setDescription] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const editInitialType = props.mode === "edit" ? props.initialType : "";
  const editInitialDescription =
    props.mode === "edit" ? props.initialDescription : "";
  const counterpartEntries =
    props.mode === "create-entry" ? props.counterpartEntries : EMPTY_ENTRIES;
  const chapters =
    props.mode === "create-chapter" ? props.chapters : EMPTY_CHAPTERS;
  const fromChapterEntries =
    props.mode === "create-from-chapter" ? props.entries : EMPTY_ENTRIES;

  useEffect(() => {
    setLocalError(null);
    if (props.mode === "edit") {
      setRelationshipType(editInitialType);
      setDescription(editInitialDescription);
      return;
    }
    setRelationshipType("");
    setDescription("");
    setCurrentIsSource(true);
    setChapterIsSource(true);
    setCounterpartEntryId("");
    setChapterId("");
    setFromChapterEntryId("");
  }, [props.mode, editInitialType, editInitialDescription]);

  useEffect(() => {
    if (props.mode !== "create-entry") {
      return;
    }
    if (
      counterpartEntryId &&
      counterpartEntries.some((entry) => entry.id === counterpartEntryId)
    ) {
      return;
    }
    setCounterpartEntryId(counterpartEntries[0]?.id ?? "");
  }, [props.mode, counterpartEntries, counterpartEntryId]);

  useEffect(() => {
    if (props.mode !== "create-chapter") {
      return;
    }
    if (chapterId && chapters.some((chapter) => chapter.id === chapterId)) {
      return;
    }
    setChapterId(chapters[0]?.id ?? "");
  }, [props.mode, chapters, chapterId]);

  useEffect(() => {
    if (props.mode !== "create-from-chapter") {
      return;
    }
    if (
      fromChapterEntryId &&
      fromChapterEntries.some((entry) => entry.id === fromChapterEntryId)
    ) {
      return;
    }
    setFromChapterEntryId(fromChapterEntries[0]?.id ?? "");
  }, [props.mode, fromChapterEntries, fromChapterEntryId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedType = relationshipType.trim();
    if (!trimmedType) {
      setLocalError(translate("writing.relationship.typeRequired"));
      return;
    }
    setLocalError(null);

    if (props.mode === "edit") {
      await props.onSubmit({
        relationshipType: trimmedType,
        description: description.trim(),
      });
      return;
    }

    if (props.mode === "create-entry") {
      if (!counterpartEntryId) {
        setLocalError(translate("writing.relationship.selectEntry"));
        return;
      }
      await props.onSubmit({
        counterpartEntryId,
        currentIsSource,
        relationshipType: trimmedType,
        description: description.trim(),
      });
      return;
    }

    if (props.mode === "create-from-chapter") {
      if (!fromChapterEntryId) {
        setLocalError(translate("writing.relationship.selectEntry"));
        return;
      }
      await props.onSubmit({
        entryId: fromChapterEntryId,
        chapterIsSource,
        relationshipType: trimmedType,
        description: description.trim(),
      });
      return;
    }

    if (!chapterId) {
      setLocalError(translate("writing.relationship.selectChapter"));
      return;
    }
    await props.onSubmit({
      chapterId,
      currentIsSource,
      relationshipType: trimmedType,
      description: description.trim(),
    });
  }

  const title =
    props.mode === "create-entry"
      ? translate("writing.relationship.createEntry")
      : props.mode === "create-chapter"
        ? translate("writing.relationship.createChapter")
        : props.mode === "create-from-chapter"
          ? translate("writing.relationship.createFromChapter")
          : translate("writing.relationship.edit");

  return (
    <DialogBackdrop
      onClose={props.onClose}
      escapeDismissible={!busy}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {title}
        </h2>
        <form
          className="form-stack"
          onSubmit={(event) => void handleSubmit(event)}
        >
          {props.mode === "create-entry" ? (
            <>
              <label className="field">
                <span>{translate("writing.relationship.relatedEntry")}</span>
                <select
                  value={counterpartEntryId}
                  onChange={(event) => setCounterpartEntryId(event.target.value)}
                  disabled={
                    busy ||
                    !!props.entriesLoading ||
                    props.counterpartEntries.length === 0
                  }
                  autoFocus
                >
                  {props.entriesLoading ? (
                    <option value="">
                      {translate("writing.relationship.loadingEntries")}
                    </option>
                  ) : props.counterpartEntries.length === 0 ? (
                    <option value="">
                      {translate("writing.relationship.noOtherEntries")}
                    </option>
                  ) : (
                    props.counterpartEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              {props.entriesError ? (
                <p className="status status--error">{props.entriesError}</p>
              ) : null}
              <label className="field">
                <span>{translate("writing.relationship.direction")}</span>
                <select
                  value={currentIsSource ? "outgoing" : "incoming"}
                  onChange={(event) =>
                    setCurrentIsSource(event.target.value === "outgoing")
                  }
                  disabled={busy}
                >
                  <option value="outgoing">
                    {translate("writing.relationship.dir.entryToEntry")}
                  </option>
                  <option value="incoming">
                    {translate("writing.relationship.dir.entryFromEntry")}
                  </option>
                </select>
              </label>
            </>
          ) : null}

          {props.mode === "create-chapter" ? (
            <>
              <label className="field">
                <span>{translate("writing.relationship.chapter")}</span>
                <select
                  value={chapterId}
                  onChange={(event) => setChapterId(event.target.value)}
                  disabled={
                    busy || props.chaptersLoading || props.chapters.length === 0
                  }
                  autoFocus
                >
                  {props.chaptersLoading ? (
                    <option value="">
                      {translate("writing.relationship.loadingChapters")}
                    </option>
                  ) : props.chapters.length === 0 ? (
                    <option value="">
                      {translate("writing.relationship.noChapters")}
                    </option>
                  ) : (
                    props.chapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </option>
                    ))
                  )}
                </select>
              </label>
              {props.chaptersError ? (
                <p className="status status--error">{props.chaptersError}</p>
              ) : null}
              <label className="field">
                <span>{translate("writing.relationship.direction")}</span>
                <select
                  value={currentIsSource ? "outgoing" : "incoming"}
                  onChange={(event) =>
                    setCurrentIsSource(event.target.value === "outgoing")
                  }
                  disabled={busy}
                >
                  <option value="outgoing">
                    {translate("writing.relationship.dir.entryToChapterAlt")}
                  </option>
                  <option value="incoming">
                    {translate("writing.relationship.dir.chapterToEntryAlt")}
                  </option>
                </select>
              </label>
            </>
          ) : null}

          {props.mode === "create-from-chapter" ? (
            <>
              <label className="field">
                <span>{translate("writing.relationship.entry")}</span>
                <select
                  value={fromChapterEntryId}
                  onChange={(event) =>
                    setFromChapterEntryId(event.target.value)
                  }
                  disabled={
                    busy ||
                    !!props.entriesLoading ||
                    props.entries.length === 0
                  }
                  autoFocus
                >
                  {props.entriesLoading ? (
                    <option value="">
                      {translate("writing.relationship.loadingEntries")}
                    </option>
                  ) : props.entries.length === 0 ? (
                    <option value="">
                      {translate("writing.relationship.noEntries")}
                    </option>
                  ) : (
                    props.entries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.name}
                      </option>
                    ))
                  )}
                </select>
              </label>
              {props.entriesError ? (
                <p className="status status--error">{props.entriesError}</p>
              ) : null}
              <label className="field">
                <span>{translate("writing.relationship.direction")}</span>
                <select
                  value={chapterIsSource ? "outgoing" : "incoming"}
                  onChange={(event) =>
                    setChapterIsSource(event.target.value === "outgoing")
                  }
                  disabled={busy}
                >
                  <option value="outgoing">
                    {translate("writing.relationship.dir.chapterToEntry")}
                  </option>
                  <option value="incoming">
                    {translate("writing.relationship.dir.entryToChapter")}
                  </option>
                </select>
              </label>
            </>
          ) : null}

          <label className="field">
            <span>{translate("writing.relationship.type")}</span>
            <input
              value={relationshipType}
              onChange={(event) => setRelationshipType(event.target.value)}
              disabled={busy}
              autoFocus={props.mode === "edit"}
              placeholder={translate("writing.relationship.typePlaceholder")}
            />
          </label>
          <label className="field">
            <span>{translate("common.description")}</span>
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={busy}
            />
          </label>

          {localError || error ? (
            <p className="status status--error">{localError ?? error}</p>
          ) : null}

          <div className="dialog__actions">
            <button
              type="submit"
              disabled={
                busy ||
                (props.mode === "create-entry" &&
                  (!!props.entriesLoading ||
                    props.counterpartEntries.length === 0)) ||
                (props.mode === "create-chapter" &&
                  (props.chaptersLoading || props.chapters.length === 0)) ||
                (props.mode === "create-from-chapter" &&
                  (!!props.entriesLoading || props.entries.length === 0))
              }
            >
              {props.mode === "edit"
                ? translate("common.save")
                : translate("common.create")}
            </button>
            <button type="button" onClick={props.onClose} disabled={busy}>
              {translate("common.cancel")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
