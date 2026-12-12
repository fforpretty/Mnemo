import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import type { KnowledgeType } from "../../types/knowledgeType";
import type { KnowledgeFieldType } from "./knowledgeSchema";
import {
  createEditableField,
  loadEditableFieldsFromSchema,
  moveEditableField,
  serializeEditableFields,
  type EditableKnowledgeField,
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

const FIELD_TYPE_OPTIONS: { value: KnowledgeFieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "boolean", label: "Boolean" },
];

function initialFieldsState(
  mode: "create" | "edit",
  initial: KnowledgeType | null | undefined,
): {
  fields: EditableKnowledgeField[];
  schemaError: string | null;
} {
  if (mode === "create" || !initial) {
    return { fields: [], schemaError: null };
  }
  const loaded = loadEditableFieldsFromSchema(initial.schema);
  if (!loaded.ok) {
    return { fields: [], schemaError: loaded.error };
  }
  return { fields: loaded.fields, schemaError: null };
}

export function KnowledgeTypeFormDialog({
  mode,
  initial,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: KnowledgeTypeFormDialogProps) {
  const titleId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [fields, setFields] = useState<EditableKnowledgeField[]>(
    () => initialFieldsState(mode, initial).fields,
  );
  const [schemaError, setSchemaError] = useState<string | null>(
    () => initialFieldsState(mode, initial).schemaError,
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    const next = initialFieldsState(mode, initial);
    setFields(next.fields);
    setSchemaError(next.schemaError);
    setLocalError(null);
  }, [initial, mode]);

  const schemaBlocked = schemaError !== null;
  const formLocked = busy || schemaBlocked;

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
      setLocalError(
        "This type’s field schema cannot be edited until the stored JSON is fixed. Saving is disabled so the schema is not overwritten.",
      );
      return;
    }

    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError("Type name is required.");
      return;
    }

    const serialized = serializeEditableFields(fields);
    if (!serialized.ok) {
      setLocalError(serialized.error);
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
          {mode === "create" ? "Create custom type" : "Edit custom type"}
        </h2>
        <form
          className="form-stack"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <label className="field">
            <span>Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
              autoFocus
            />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={busy}
              rows={3}
            />
          </label>

          <div className="knowledge-type-fields" aria-label="Custom fields">
            <div className="knowledge-type-fields__header">
              <span className="field__label">Custom fields</span>
              <button
                type="button"
                disabled={formLocked}
                onClick={handleAddField}
              >
                Add field
              </button>
            </div>
            <p className="settings-note">
              Only entries of this custom type use these fields. Deleting a
              field here does not erase existing entry values.
            </p>

            {schemaError ? (
              <p className="status status--error">
                Stored schema is invalid and cannot be edited safely:{" "}
                {schemaError}
              </p>
            ) : null}

            {!schemaError && fields.length === 0 ? (
              <p className="tree-empty">No custom fields yet.</p>
            ) : null}

            {!schemaError ? (
              <ul className="knowledge-type-fields__list">
                {fields.map((field, index) => (
                  <li
                    key={field.clientId}
                    className="knowledge-type-fields__row"
                  >
                    <label className="field knowledge-type-fields__cell">
                      <span>Key</span>
                      <input
                        value={field.key}
                        disabled={formLocked || field.keyLocked}
                        title={
                          field.keyLocked
                            ? "Existing field keys cannot be changed"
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
                      <span>Label</span>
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
                      <span>Type</span>
                      <select
                        value={field.type}
                        disabled={formLocked}
                        onChange={(event) =>
                          updateField(field.clientId, {
                            type: event.target.value as KnowledgeFieldType,
                          })
                        }
                      >
                        {FIELD_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="knowledge-type-fields__row-actions">
                      <button
                        type="button"
                        disabled={formLocked || index === 0}
                        title="Move up"
                        onClick={() => handleMove(field.clientId, "up")}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={formLocked || index === fields.length - 1}
                        title="Move down"
                        onClick={() => handleMove(field.clientId, "down")}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={formLocked}
                        title="Remove field"
                        onClick={() => handleRemoveField(field.clientId)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {localError || error ? (
            <p className="status status--error">{localError ?? error}</p>
          ) : null}
          <div className="dialog__actions">
            <button type="submit" disabled={busy || schemaBlocked}>
              {mode === "create" ? "Create" : "Save"}
            </button>
            <button type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
