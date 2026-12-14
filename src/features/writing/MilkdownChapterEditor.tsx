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
  /** Cursor-like: add the current text selection to Agent chat context. */
  onAddSelectionToChat?: (text: string) => void;
};

type SelectionToolbarState = {
  text: string;
  top: number;
  left: number;
};

function MilkdownInner({
  documentKey,
  initialMarkdown,
  onMarkdownChange,
  onEditActivity,
  onCompositionEnd,
  disabled = false,
  onAddSelectionToChat,
}: MilkdownChapterEditorProps) {
  const translate = useT();
  const rootElRef = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initialMarkdown);
  const onChangeRef = useRef(onMarkdownChange);
  const onEditActivityRef = useRef(onEditActivity);
  const onCompositionEndRef = useRef(onCompositionEnd);
  const disabledRef = useRef(disabled);
  const [selectionToolbar, setSelectionToolbar] =
    useState<SelectionToolbarState | null>(null);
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

  useEffect(() => {
    if (!onAddSelectionToChat || lockedChrome) {
      setSelectionToolbar(null);
      return;
    }

    function hideToolbar() {
      setSelectionToolbar(null);
    }

    function updateToolbar() {
      const root = rootElRef.current;
      if (!root) {
        hideToolbar();
        return;
      }
      const selection = window.getSelection();
      if (
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        !selection.anchorNode ||
        !selection.focusNode ||
        (!root.contains(selection.anchorNode) &&
          !root.contains(selection.focusNode))
      ) {
        hideToolbar();
        return;
      }
      const text = selection.toString().replace(/\u00a0/g, " ").trim();
      if (text.length < 1) {
        hideToolbar();
        return;
      }
      const range = selection.getRangeAt(0);
      // Multi-line selections: bounding box spans full line width. Use the
      // last client rect so the chip sits next to the selection end.
      const clientRects = Array.from(range.getClientRects()).filter(
        (item) => item.width > 0 || item.height > 0,
      );
      const endRect =
        clientRects.length > 0
          ? clientRects[clientRects.length - 1]!
          : range.getBoundingClientRect();
      if (endRect.width === 0 && endRect.height === 0) {
        hideToolbar();
        return;
      }
      const toolbarWidth = 132;
      const top = Math.min(endRect.bottom + 6, window.innerHeight - 44);
      // Prefer sitting under the last selected glyphs, not the block's right edge.
      const preferredLeft = endRect.right - toolbarWidth;
      const left = Math.max(
        8,
        Math.min(preferredLeft, window.innerWidth - toolbarWidth - 8),
      );
      setSelectionToolbar({ text, top, left });
    }

    function onPointerUp() {
      window.requestAnimationFrame(updateToolbar);
    }

    function onKeyUp(event: KeyboardEvent) {
      if (
        event.key === "Shift" ||
        event.key.startsWith("Arrow") ||
        event.key === "Home" ||
        event.key === "End" ||
        event.key === "A"
      ) {
        window.requestAnimationFrame(updateToolbar);
      }
    }

    function onScroll() {
      hideToolbar();
    }

    document.addEventListener("selectionchange", updateToolbar);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("keyup", onKeyUp);
    rootElRef.current?.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("selectionchange", updateToolbar);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("keyup", onKeyUp);
      rootElRef.current?.removeEventListener("scroll", onScroll, true);
    };
  }, [onAddSelectionToChat, lockedChrome, documentKey]);

  return (
    <div
      ref={rootElRef}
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
      {selectionToolbar && onAddSelectionToChat ? (
        <div
          className="editor-selection-toolbar"
          style={{
            top: selectionToolbar.top,
            left: selectionToolbar.left,
          }}
          role="toolbar"
          aria-label={translate("agent.selection.addToChatAria")}
        >
          <button
            type="button"
            className="editor-selection-toolbar__btn"
            onMouseDown={(event) => {
              // Keep the selection while activating the button.
              event.preventDefault();
            }}
            onClick={() => {
              onAddSelectionToChat(selectionToolbar.text);
              setSelectionToolbar(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            {translate("agent.selection.addToChat")}
          </button>
        </div>
      ) : null}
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
