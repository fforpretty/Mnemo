import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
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
  const t = useT();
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
      setLocalError(t("knowledge.tags.nameRequired"));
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
          {mode === "create"
            ? t("knowledge.tags.create")
            : t("knowledge.tags.rename")}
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
          {localError || error ? (
            <p className="status status--error">{localError ?? error}</p>
          ) : null}
          <div className="dialog__actions">
            <button type="submit" disabled={busy}>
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
