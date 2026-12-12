import { useEffect, useId, useState, type FormEvent } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { knowledgeTypeDisplayName, useT } from "../../i18n";
import type { KnowledgeType } from "../../types/knowledgeType";

export type KnowledgeEntryFormValues = {
  name: string;
  typeId: string;
};

type KnowledgeEntryFormDialogProps = {
  types: KnowledgeType[];
  defaultTypeId: string | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: KnowledgeEntryFormValues) => void | Promise<void>;
};

export function KnowledgeEntryFormDialog({
  types,
  defaultTypeId,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: KnowledgeEntryFormDialogProps) {
  const t = useT();
  const titleId = useId();
  const initialType =
    defaultTypeId && types.some((item) => item.id === defaultTypeId)
      ? defaultTypeId
      : (types[0]?.id ?? "");
  const [name, setName] = useState("");
  const [typeId, setTypeId] = useState(initialType);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setName("");
    setTypeId(initialType);
    setLocalError(null);
  }, [initialType]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setLocalError(t("knowledge.entries.nameRequired"));
      return;
    }
    if (!typeId) {
      setLocalError(t("knowledge.entries.selectType"));
      return;
    }
    setLocalError(null);
    await onSubmit({ name: trimmed, typeId });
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
          {t("knowledge.entries.create")}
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
            <span>{t("knowledge.fields.type")}</span>
            <select
              value={typeId}
              onChange={(event) => setTypeId(event.target.value)}
              disabled={busy || types.length === 0}
            >
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {knowledgeTypeDisplayName(type)}
                  {type.is_builtin ? t("knowledge.builtin.suffix") : ""}
                </option>
              ))}
            </select>
          </label>
          {localError || error ? (
            <p className="status status--error">{localError ?? error}</p>
          ) : null}
          <div className="dialog__actions">
            <button type="submit" disabled={busy || types.length === 0}>
              {t("common.create")}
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
