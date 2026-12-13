import { useId } from "react";
import { DialogBackdrop } from "./DialogBackdrop";
import { useT } from "../i18n";

export type ConfirmDialogProps = {
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  /** Styles the confirm action as a destructive control. */
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * Shared yes/no confirm modal (DialogBackdrop + dialog chrome).
 * Prefer this over `window.confirm` so confirm UI matches the app.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busy = false,
  danger = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const t = useT();
  const titleId = useId();

  return (
    <DialogBackdrop
      onClose={busy ? () => undefined : onCancel}
      escapeDismissible={!busy}
      closeOnBackdropClick={!busy}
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
        <p className="settings-note">{message}</p>
        <div className="dialog__actions">
          <button type="button" disabled={busy} onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className={danger ? "button--danger" : undefined}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
}
