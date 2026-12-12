import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import type { Tag } from "../../types/tag";

export type KnowledgeTagFormValues = {
  name: string;
};

type KnowledgeTagFormDialogProps = {
  mode: "create" | "rename";
  initial?: Tag | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: KnowledgeTagFormValues) => void | Promise<void>;
};

export function KnowledgeTagFormDialog({
  mode,
  initial,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: KnowledgeTagFormDialogProps) {
  const titleId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName(initial?.name ?? "");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError("Tag name is required.");
      return;
    }
    setLocalError(null);
    await onSubmit({ name: trimmed });
  }

  return (
    <DialogBackdrop onClose={onClose} escapeDismissible={!busy}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {mode === "create" ? "Create tag" : "Rename tag"}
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
    </DialogBackdrop>
  );
}
