import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
import {
  EDITABLE_PROJECT_STATUSES,
  formatProjectStatus,
  type EditableProjectStatus,
  type Project,
} from "../../types/project";

export type ProjectFormValues = {
  name: string;
  description: string;
  status: EditableProjectStatus;
};

type ProjectFormDialogProps = {
  mode: "create" | "edit";
  initial?: Project | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => void | Promise<void>;
};

export function ProjectFormDialog({
  mode,
  initial,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: ProjectFormDialogProps) {
  const t = useT();
  const titleId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [status, setStatus] = useState<EditableProjectStatus>(
    initial && initial.status !== "archived" ? initial.status : "active",
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    setStatus(initial && initial.status !== "archived" ? initial.status : "active");
    setLocalError(null);
  }, [initial, mode]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setLocalError(t("writing.projects.nameRequired"));
      return;
    }
    setLocalError(null);
    await onSubmit({
      name: trimmedName,
      description: description.trim(),
      status,
    });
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
            ? t("writing.projects.create")
            : t("writing.projects.edit")}
        </h2>
        <form className="dialog__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="settings-field">
            <span>{t("common.name")}</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="settings-field">
            <span>{t("common.description")}</span>
            <textarea
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>{t("common.status")}</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as EditableProjectStatus)}
              disabled={busy}
            >
              {EDITABLE_PROJECT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {formatProjectStatus(value)}
                </option>
              ))}
            </select>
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
