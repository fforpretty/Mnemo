import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
import type { KnowledgeType } from "../../types/knowledgeType";
import type {
  KnowledgeFieldType,
  KnowledgeSchemaFailureKind,
} from "./knowledgeSchema";
import { formatKnowledgeSchemaFailure } from "./knowledgeSchemaMessages";
import {
  createEditableField,
  formatFieldValidationIssue,
  loadEditableFieldsFromSchema,
  moveEditableField,
  serializeEditableFields,
  type EditableKnowledgeField,
  type FieldValidationIssue,
} from "./knowledgeTypeFormFields";

export type KnowledgeTypeFormValues = {
  name: string;
  description: string;
  schema: string;
};

type KnowledgeTypeFormDialogProps = {
  mode: "create" | "edit";
  initial?: KnowledgeType | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: KnowledgeTypeFormValues) => void | Promise<void>;
};

const FIELD_TYPE_VALUES: KnowledgeFieldType[] = [
  "text",
  "textarea",
  "number",
  "boolean",
];

function initialFieldsState(
  mode: "create" | "edit",
  initial: KnowledgeType | null | undefined,
): {
  fields: EditableKnowledgeField[];
  schemaErrorKind: KnowledgeSchemaFailureKind | null;
} {
  if (mode === "create" || !initial) {
    return { fields: [], schemaErrorKind: null };
  }
  const loaded = loadEditableFieldsFromSchema(initial.schema);
  if (!loaded.ok) {
    return { fields: [], schemaErrorKind: loaded.kind };
  }
  return { fields: loaded.fields, schemaErrorKind: null };
}

type TypeFormLocalError =
  | { kind: "schemaBlocked" }
  | { kind: "nameRequired" }
  | { kind: "fieldIssue"; issue: FieldValidationIssue }
  | { kind: "schemaKind"; schemaKind: KnowledgeSchemaFailureKind };

export function KnowledgeTypeFormDialog({
  mode,
  initial,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: KnowledgeTypeFormDialogProps) {
  const t = useT();
  const titleId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [fields, setFields] = useState<EditableKnowledgeField[]>(
    () => initialFieldsState(mode, initial).fields,
  );
  const [schemaErrorKind, setSchemaErrorKind] = useState<
    KnowledgeSchemaFailureKind | null
  >(() => initialFieldsState(mode, initial).schemaErrorKind);
  const [localError, setLocalError] = useState<TypeFormLocalError | null>(null);

  useEffect(() => {
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    const next = initialFieldsState(mode, initial);
    setFields(next.fields);
    setSchemaErrorKind(next.schemaErrorKind);
    setLocalError(null);
  }, [initial, mode]);

  const schemaBlocked = schemaErrorKind !== null;
  const formLocked = busy || schemaBlocked;

  function fieldTypeLabel(value: KnowledgeFieldType): string {
    switch (value) {
      case "text":
        return t("knowledge.fields.type.text");
      case "textarea":
        return t("knowledge.fields.type.textarea");
      case "number":
        return t("knowledge.fields.type.number");
      case "boolean":
        return t("knowledge.fields.type.boolean");
    }
  }

  function updateField(
    clientId: string,
    patch: Partial<Pick<EditableKnowledgeField, "key" | "label" | "type">>,
  ) {
    setFields((prev) =>
      prev.map((field) => {
        if (field.clientId !== clientId) {
          return field;
        }
        if (field.keyLocked && Object.prototype.hasOwnProperty.call(patch, "key")) {
          const rest = { ...patch };
          delete rest.key;
          return { ...field, ...rest };
        }
        return { ...field, ...patch };
      }),
    );
  }

  function handleAddField() {
    setFields((prev) => [...prev, createEditableField()]);
    setLocalError(null);
  }

  function handleRemoveField(clientId: string) {
    setFields((prev) => prev.filter((field) => field.clientId !== clientId));
    setLocalError(null);
  }

  function handleMove(clientId: string, direction: "up" | "down") {
    setFields((prev) => {
      const index = prev.findIndex((field) => field.clientId === clientId);
      if (index < 0) {
        return prev;
      }
      return moveEditableField(prev, index, direction);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (schemaBlocked) {
      setLocalError({ kind: "schemaBlocked" });
      return;
    }

    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError({ kind: "nameRequired" });
      return;
    }

    const serialized = serializeEditableFields(fields);
    if (!serialized.ok) {
      if ("fieldIssue" in serialized) {
        setLocalError({ kind: "fieldIssue", issue: serialized.fieldIssue });
      } else {
        setLocalError({ kind: "schemaKind", schemaKind: serialized.schemaKind });
      }
      return;
    }

    setLocalError(null);
    await onSubmit({
      name: trimmed,
      description: description.trim(),
      schema: serialized.schema,
    });
  }

  return (
    <DialogBackdrop onClose={onClose} escapeDismissible={!busy}>
      <div
        className="dialog dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {mode === "create"
            ? t("knowledge.types.create")
            : t("knowledge.types.edit")}
        </h2>
        <form
          className="form-stack"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="field">
            <span>{t("common.name")}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
              autoFocus
            />
          </label>
          <label className="field">
            <span>{t("common.description")}</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={busy}
              rows={3}
            />
          </label>

          <div
            className="knowledge-type-fields"
            aria-label={t("knowledge.fields.aria")}
          >
            <div className="knowledge-type-fields__header">
              <span className="field__label">{t("knowledge.fields.title")}</span>
              <button
                type="button"
                disabled={formLocked}
                onClick={handleAddField}
              >
                {t("knowledge.fields.add")}
              </button>
            </div>
            <p className="settings-note">{t("knowledge.fields.note")}</p>

            {schemaErrorKind ? (
              <p className="status status--error">
                {t("knowledge.types.schemaInvalid", {
                  reason: formatKnowledgeSchemaFailure(schemaErrorKind),
                })}
              </p>
            ) : null}

            {!schemaErrorKind && fields.length === 0 ? (
              <p className="tree-empty">{t("knowledge.fields.empty")}</p>
            ) : null}

            {!schemaErrorKind ? (
              <ul className="knowledge-type-fields__list">
                {fields.map((field, index) => (
                  <li
                    key={field.clientId}
                    className="knowledge-type-fields__row"
                  >
                    <label className="field knowledge-type-fields__cell">
                      <span>{t("knowledge.fields.key")}</span>
                      <input
                        value={field.key}
                        disabled={formLocked || field.keyLocked}
                        title={
                          field.keyLocked
                            ? t("knowledge.fields.keyLocked")
                            : undefined
                        }
                        onChange={(event) =>
                          updateField(field.clientId, {
                            key: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field knowledge-type-fields__cell">
                      <span>{t("knowledge.fields.label")}</span>
                      <input
                        value={field.label}
                        disabled={formLocked}
                        onChange={(event) =>
                          updateField(field.clientId, {
                            label: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="field knowledge-type-fields__cell">
                      <span>{t("knowledge.fields.type")}</span>
                      <select
                        value={field.type}
                        disabled={formLocked}
                        onChange={(event) =>
                          updateField(field.clientId, {
                            type: event.target.value as KnowledgeFieldType,
                          })
                        }
                      >
                        {FIELD_TYPE_VALUES.map((value) => (
                          <option key={value} value={value}>
                            {fieldTypeLabel(value)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="knowledge-type-fields__row-actions">
                      <button
                        type="button"
                        disabled={formLocked || index === 0}
                        title={t("knowledge.fields.moveUp")}
                        onClick={() => handleMove(field.clientId, "up")}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={formLocked || index === fields.length - 1}
                        title={t("knowledge.fields.moveDown")}
                        onClick={() => handleMove(field.clientId, "down")}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={formLocked}
                        title={t("knowledge.fields.removeTitle")}
                        onClick={() => handleRemoveField(field.clientId)}
                      >
                        {t("knowledge.fields.remove")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {localError || error ? (
            <p className="status status--error">
              {localError
                ? localError.kind === "schemaBlocked"
                  ? t("knowledge.types.schemaBlocked")
                  : localError.kind === "nameRequired"
                    ? t("knowledge.types.nameRequired")
                    : localError.kind === "fieldIssue"
                      ? formatFieldValidationIssue(localError.issue)
                      : formatKnowledgeSchemaFailure(localError.schemaKind)
                : error}
            </p>
          ) : null}
          <div className="dialog__actions">
            <button type="submit" disabled={busy || schemaBlocked}>
              {mode === "create" ? t("common.create") : t("common.save")}
            </button>
            <button type="button" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
