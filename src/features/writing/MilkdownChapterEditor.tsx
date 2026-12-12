import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  rootCtx,
} from "@milkdown/kit/core";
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
import { callCommand, getMarkdown } from "@milkdown/kit/utils";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import {
  resolveEditActivityEnabled,
  resolveEditorCommandsEnabled,
  resolveEditorEditable,
} from "./editorEditableGate";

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
  const translate = useT();
  const initialRef = useRef(initialMarkdown);
  const onChangeRef = useRef(onMarkdownChange);
  const onEditActivityRef = useRef(onEditActivity);
  const onCompositionEndRef = useRef(onCompositionEnd);
  const disabledRef = useRef(disabled);
  /** Scheme A: false until the first markdownUpdated has been delivered to the parent. */
  const initialAcceptDoneRef = useRef(false);
  const [initialAcceptDone, setInitialAcceptDone] = useState(false);

  onChangeRef.current = onMarkdownChange;
  onEditActivityRef.current = onEditActivity;
  onCompositionEndRef.current = onCompositionEnd;
  disabledRef.current = disabled;

  function isEditableNow(): boolean {
    return resolveEditorEditable({
      disabled: disabledRef.current,
      initialAcceptDone: initialAcceptDoneRef.current,
    });
  }

  function syncViewEditable(
    view: { setProps: (props: { editable: () => boolean }) => void },
  ): void {
    view.setProps({
      editable: () => isEditableNow(),
    });
  }

  /** Complete Scheme A accept while still non-editable, then unlock. */
  function finishInitialAccept(markdown: string, view: {
    setProps: (props: { editable: () => boolean }) => void;
  }): void {
    if (initialAcceptDoneRef.current) {
      return;
    }
    onChangeRef.current(markdown);
    initialAcceptDoneRef.current = true;
    setInitialAcceptDone(true);
    syncViewEditable(view);
  }

  useEditor(
    (root) =>
      Editor.make()
        .config((ctx) => {
          ctx.set(rootCtx, root);
          ctx.set(defaultValueCtx, initialRef.current);
          ctx.update(editorViewOptionsCtx, (prev) => ({
            ...prev,
            editable: () => isEditableNow(),
          }));
          ctx.get(listenerCtx).markdownUpdated((listenerCtxInner, markdown) => {
            // Real edits after hydrate. Also a defense path if a doc change
            // is reported before the Created-effect hydrate runs.
            if (!initialAcceptDoneRef.current) {
              finishInitialAccept(
                markdown,
                listenerCtxInner.get(editorViewCtx),
              );
              return;
            }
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

  // Milkdown does not emit markdownUpdated on quiet open (only on doc change).
  // Hydrate from getMarkdown as soon as the instance is Created, then unlock.
  useEffect(() => {
    if (loading) {
      return;
    }
    const editor = get();
    if (!editor) {
      return;
    }
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      if (!initialAcceptDoneRef.current) {
        const markdown = getMarkdown()(ctx);
        finishInitialAccept(markdown, view);
        return;
      }
      syncViewEditable(view);
    });
  }, [disabled, loading, get, initialAcceptDone]);

  const commandsEnabled = resolveEditorCommandsEnabled({
    disabled,
    loading,
    initialAcceptDone,
  });
  const activityEnabled = resolveEditActivityEnabled({
    disabled,
    initialAcceptDone,
  });

  function runCommand(action: (editor: NonNullable<ReturnType<typeof get>>) => void) {
    if (!commandsEnabled) {
      return;
    }
    const editor = get();
    if (!editor) {
      return;
    }
    action(editor);
  }

  function notifyEditActivity() {
    if (!activityEnabled) {
      return;
    }
    onEditActivityRef.current?.();
  }

  function notifyCompositionEnd() {
    if (!activityEnabled) {
      return;
    }
    onCompositionEndRef.current?.();
  }

  const lockedChrome = disabled || !initialAcceptDone;

  return (
    <div
      className={`milkdown-chapter ${disabled ? "is-disabled" : ""}${
        !disabled && !initialAcceptDone ? " is-awaiting-accept" : ""
      }`}
      onBeforeInput={notifyEditActivity}
      onCompositionStart={notifyEditActivity}
      onCompositionEnd={notifyCompositionEnd}
    >
      <div
        className="editor-toolbar"
        role="toolbar"
        aria-label={translate("writing.toolbar.aria")}
      >
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 1)))
          }
        >
          H1
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 2)))
          }
        >
          H2
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInHeadingCommand.key, 3)))
          }
        >
          H3
        </button>
        <span className="editor-toolbar__sep" />
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(toggleStrongCommand.key)))
          }
        >
          {translate("writing.toolbar.bold")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(toggleEmphasisCommand.key)))
          }
        >
          {translate("writing.toolbar.italic")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(toggleStrikethroughCommand.key)),
            )
          }
        >
          {translate("writing.toolbar.strike")}
        </button>
        <span className="editor-toolbar__sep" />
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(wrapInBulletListCommand.key)))
          }
        >
          {translate("writing.toolbar.bullets")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(wrapInOrderedListCommand.key)),
            )
          }
        >
          {translate("writing.toolbar.numbers")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(wrapInBlockquoteCommand.key)),
            )
          }
        >
          {translate("writing.toolbar.quote")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) => editor.action(callCommand(createCodeBlockCommand.key)))
          }
        >
          {translate("writing.toolbar.code")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() => {
            const href = window.prompt(
              translate("writing.toolbar.linkPrompt"),
              "https://",
            );
            if (!href) {
              return;
            }
            runCommand((editor) =>
              editor.action(callCommand(toggleLinkCommand.key, { href })),
            );
          }}
        >
          {translate("writing.toolbar.link")}
        </button>
        <button
          type="button"
          disabled={!commandsEnabled}
          onClick={() =>
            runCommand((editor) =>
              editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 })),
            )
          }
        >
          {translate("writing.toolbar.table")}
        </button>
      </div>
      <div
        className="milkdown-chapter__surface"
        aria-busy={lockedChrome && !disabled ? true : undefined}
      >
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
