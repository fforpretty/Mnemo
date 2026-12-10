import { Editor, defaultValueCtx, rootCtx } from "@milkdown/kit/core";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import {
  createCodeBlockCommand,
  toggleEmphasisCommand,
  toggleLinkCommand,
  toggleStrongCommand,
  wrapInHeadingCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInOrderedListCommand,
} from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import {
  insertTableCommand,
  toggleStrikethroughCommand,
} from "@milkdown/kit/preset/gfm";
import { history } from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { Milkdown, MilkdownProvider, useEditor, useInstance } from "@milkdown/react";
import { callCommand } from "@milkdown/kit/utils";
import { useRef } from "react";

export type MilkdownChapterEditorProps = {
  /** Stable per open document; changing this remounts the editor. */
  documentKey: string;
  initialMarkdown: string;
  onMarkdownChange: (markdown: string) => void;
  /**
   * Fires on local typing / IME composition start, before markdown may update.
   * Used to show Unsaved immediately while composing.
   */
  onEditActivity?: () => void;
  /** Fires when IME composition ends; parent can clear optimistic Unsaved if draft unchanged. */
  onCompositionEnd?: () => void;
  disabled?: boolean;
};

function MilkdownInner({
  documentKey,
  initialMarkdown,
  onMarkdownChange,
  onEditActivity,
  onCompositionEnd,
  disabled = false,
}: MilkdownChapterEditorProps) {
  const initialRef = useRef(initialMarkdown);
  const onChangeRef = useRef(onMarkdownChange);
  const onEditActivityRef = useRef(onEditActivity);
  const onCompositionEndRef = useRef(onCompositionEnd);
  onChangeRef.current = onMarkdownChange;
  onEditActivityRef.current = onEditActivity;
  onCompositionEndRef.current = onCompositionEnd;

  useEditor(
    (root) =>
      Editor.make()
        .config((ctx) => {
          ctx.set(rootCtx, root);
          ctx.set(defaultValueCtx, initialRef.current);
          ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
            onChangeRef.current(markdown);
          });
        })
        .use(commonmark)
        .use(gfm)
        .use(history)
        .use(listener),
    [documentKey],
  );

  const [loading, get] = useInstance();

  function runCommand(action: (editor: NonNullable<ReturnType<typeof get>>) => void) {
    if (disabled || loading) {
      return;
    }
    const editor = get();
    if (!editor) {
      return;
    }
    action(editor);
  }

  function notifyEditActivity() {
    if (disabled) {
      return;
    }
    onEditActivityRef.current?.();
  }

  function notifyCompositionEnd() {
    if (disabled) {
      return;
    }
    onCompositionEndRef.current?.();
  }

  return (
    <div
      className={`milkdown-chapter ${disabled ? "is-disabled" : ""}`}
      onBeforeInput={notifyEditActivity}
      onCompositionStart={notifyEditActivity}
      onCompositionEnd={notifyCompositionEnd}
    >
      <div className="editor-toolbar" role="toolbar" aria-label="Formatting">
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 1)))
          }
        >
          H1
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 2)))
          }
        >
          H2
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 3)))
          }
        >
          H3
        </button>
        <span className="editor-toolbar__sep" />
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(toggleStrongCommand.key)))
          }
        >
          Bold
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(toggleEmphasisCommand.key)))
          }
        >
          Italic
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(toggleStrikethroughCommand.key)),
            )
          }
        >
          Strike
        </button>
        <span className="editor-toolbar__sep" />
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInBulletListCommand.key)))
          }
        >
          Bullets
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(wrapInOrderedListCommand.key)),
            )
          }
        >
          Numbers
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(wrapInBlockquoteCommand.key)),
            )
          }
        >
          Quote
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(createCodeBlockCommand.key)))
          }
        >
          Code
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() => {
            const href = window.prompt("Link URL", "https://");
            if (!href) {
              return;
            }
            runCommand((editor) =>
              editor.action(callCommand(toggleLinkCommand.key, { href })),
            );
          }}
        >
          Link
        </button>
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 })),
            )
          }
        >
          Table
        </button>
      </div>
      <div className="milkdown-chapter__surface">
        <Milkdown />
      </div>
    </div>
  );
}

export function MilkdownChapterEditor(props: MilkdownChapterEditorProps) {
  return (
    <MilkdownProvider key={props.documentKey}>
      <MilkdownInner {...props} />
    </MilkdownProvider>
  );
}
