import { useEffect, useId, useState, type FormEvent } from "react";
import type { KnowledgeType } from "../../types/knowledgeType";

export type KnowledgeTypeFormValues = {
  name: string;
  description: string;
};

type KnowledgeTypeFormDialogProps = {
  mode: "create" | "edit";
  initial?: KnowledgeType | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: KnowledgeTypeFormValues) => void | Promise<void>;
};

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
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError("Type name is required.");
      return;
    }
    setLocalError(null);
    await onSubmit({ name: trimmed, description: description.trim() });
  }

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="dialog__title">
          {mode === "create" ? "Create custom type" : "Edit custom type"}
        </h2>
        <form className="form-stack" onSubmit={(event) => void handleSubmit(event)}>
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
          {localError || error ? (
            <p className="status status--error">{localError ?? error}</p>
          ) : null}
          <div className="dialog__actions">
            <button type="submit" disabled={busy}>
              {mode === "create" ? "Create" : "Save"}
            </button>
            <button type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
