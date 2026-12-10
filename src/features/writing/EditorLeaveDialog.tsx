import { useEffect, useState } from "react";
import {
  isLeaveBusy,
  resolveLeavePrompt,
  subscribeLeavePrompt,
} from "./editorSession";

/**
 * Host for the shared leave-workspace prompt. Mount once near the app root.
 */
export function EditorLeaveDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => subscribeLeavePrompt(setOpen), []);

  if (!open) {
    return null;
  }

  const busy = isLeaveBusy();

  return (
    <div className="dialog-backdrop" role="presentation">
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-workspace-title"
      >
        <h2 id="leave-workspace-title" className="dialog__title">
          Unsaved changes
        </h2>
        <p>
          The current chapter has unsaved Markdown. Save before leaving, discard
          the draft, or stay in the editor.
        </p>
        <div className="dialog__actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => resolveLeavePrompt("save")}
          >
            Save and leave
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => resolveLeavePrompt("discard")}
          >
            Discard and leave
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
    </div>
  );
}
