import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import type { ChapterSummary } from "../../types/chapter";

export type ChapterFormValues = {
  title: string;
};

type ChapterFormDialogProps = {
  mode: "create" | "edit";
  initial?: ChapterSummary | null;
  contextLabel: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: ChapterFormValues) => void | Promise<void>;
};

export function ChapterFormDialog({
  mode,
  initial,
  contextLabel,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: ChapterFormDialogProps) {
  const titleId = useId();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(initial?.title ?? "");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setLocalError("Chapter title is required.");
      return;
    }
    setLocalError(null);
    await onSubmit({ title: trimmed });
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
          {mode === "create" ? "Create chapter" : "Rename chapter"}
        </h2>
        <p className="settings-note">{contextLabel}</p>
        <form className="dialog__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="settings-field">
            <span>Title</span>
            <input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          {(localError || error) && (
            <p className="status status--error">{localError ?? error}</p>
          )}
          <div className="dialog__actions">
            <button type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" disabled={busy}>
              {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
