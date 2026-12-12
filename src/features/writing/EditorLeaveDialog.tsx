import { useEffect, useState } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import {
  isLeaveBusy,
  resolveLeavePrompt,
  subscribeLeaveBusy,
  subscribeLeavePrompt,
  type LeavePromptKind,
  type LeavePromptView,
} from "./editorSession";

/**
 * Host for the shared leave / quit prompt. Mount once near the app root.
 */
export function EditorLeaveDialog() {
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

  const copy = copyForKind(view.kind);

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
          Unsaved changes
        </h2>
        <p>{copy.description}</p>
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
            Stay
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
}

function copyForKind(kind: LeavePromptKind): {
  description: string;
  save: string;
  discard: string;
} {
  if (kind === "quit") {
    return {
      description:
        "You have unsaved edits. Save before quitting, discard the draft, or stay in the app.",
      save: "Save and quit",
      discard: "Discard and quit",
    };
  }
  return {
    description:
      "You have unsaved edits. Save before leaving, discard the draft, or stay.",
    save: "Save and leave",
    discard: "Discard and leave",
  };
}
