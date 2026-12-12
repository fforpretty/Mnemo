import { useEffect, useState } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useLocale } from "../../i18n";
import {
  isLeaveBusy,
  resolveLeavePrompt,
  subscribeLeaveBusy,
  subscribeLeavePrompt,
  type LeavePromptView,
} from "./editorSession";
import { leaveDialogCopy } from "./writingLabels";

/**
 * Host for the shared leave / quit prompt. Mount once near the app root.
 */
export function EditorLeaveDialog() {
  const { locale } = useLocale();
  const [view, setView] = useState<LeavePromptView>({
    open: false,
    kind: "leave",
  });
  const [busy, setBusy] = useState(isLeaveBusy());

  useEffect(() => subscribeLeavePrompt(setView), []);
  useEffect(() => subscribeLeaveBusy(setBusy), []);

  if (!view.open) {
    return null;
  }

  const copy = leaveDialogCopy(view.kind, locale);

  return (
    <DialogBackdrop
      onClose={() => resolveLeavePrompt("stay")}
      onEscape={() => resolveLeavePrompt("stay")}
      escapeDismissible={!busy}
      closeOnBackdropClick={false}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-workspace-title"
      >
        <h2 id="leave-workspace-title" className="dialog__title">
          {copy.title}
        </h2>
        <p>{copy.description}</p>
        {busy ? <p className="status">{copy.busy}</p> : null}
        <div className="dialog__actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => resolveLeavePrompt("save")}
          >
            {copy.save}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => resolveLeavePrompt("discard")}
          >
            {copy.discard}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => resolveLeavePrompt("stay")}
          >
            {copy.stay}
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
}
