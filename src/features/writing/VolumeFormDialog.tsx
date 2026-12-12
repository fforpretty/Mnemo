import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
import type { Volume } from "../../types/volume";

export type VolumeFormValues = {
  title: string;
  description: string;
};

type VolumeFormDialogProps = {
  mode: "create" | "edit";
  initial?: Volume | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: VolumeFormValues) => void | Promise<void>;
};

export function VolumeFormDialog({
  mode,
  initial,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: VolumeFormDialogProps) {
  const t = useT();
  const titleId = useId();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(initial?.title ?? "");
    setDescription(initial?.description ?? "");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setLocalError(t("writing.volume.titleRequired"));
      return;
    }
    setLocalError(null);
    await onSubmit({ title: trimmed, description: description.trim() });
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
          {mode === "create"
            ? t("writing.volume.create")
            : t("writing.volume.edit")}
        </h2>
        <form className="dialog__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="settings-field">
            <span>{t("common.title")}</span>
            <input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="settings-field">
            <span>{t("common.description")}</span>
            <textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={busy}
            />
          </label>
          {(localError || error) && (
            <p className="status status--error">{localError ?? error}</p>
          )}
          <div className="dialog__actions">
            <button type="button" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={busy}>
              {busy
                ? t("common.saving")
                : mode === "create"
                  ? t("common.create")
                  : t("common.save")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
