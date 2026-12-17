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
import {
  history,
  redoCommand,
  undoCommand,
} from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { Milkdown, MilkdownProvider, useEditor, useInstance } from "@milkdown/react";
import { redoDepth, undoDepth } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { callCommand, getMarkdown } from "@milkdown/kit/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { dialogLayerDepth } from "../../components/dialogLayer";
import type { ContextMenuItem } from "../../components/ContextMenu";
import {
  TextEditContextMenu,
  type TextEditHistoryControls,
} from "../../components/TextEditContextMenu";
import type { TextEditCapability } from "../../components/textEditActions";
import { useT } from "../../i18n";
import {
  getFindCaseSensitive,
  setAndPersistFindCaseSensitive,
} from "../../preferences/findCaseSensitiveStore";
import { isImeCompositionKeyEvent } from "../workspaceSaveShortcut";
import { EditorFindReplaceBar } from "./EditorFindReplaceBar";
import {
  collectTextMatches,
  nextMatchIndex,
  prevMatchIndex,
  type TextRange,
} from "./editorFindReplace";
import {
  resolveEditActivityEnabled,
  resolveEditorCommandsEnabled,
  resolveEditorEditable,
} from "./editorEditableGate";
import { matchKnowledgeEntryBySelection } from "./matchKnowledgeEntrySelection";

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
  /** Project knowledge entries for selection → Knowledge jump. */
  knowledgeEntries?: ReadonlyArray<{ id: string; name: string }>;
  onOpenKnowledgeEntry?: (entryId: string) => void;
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
  knowledgeEntries = [],
  onOpenKnowledgeEntry,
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
  /** Hide the floating chip while the context menu is open. */
  const contextMenuOpenRef = useRef(false);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findMode, setFindMode] = useState<"find" | "replace">("find");
  const [findQuery, setFindQuery] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const [findCaseSensitive, setFindCaseSensitive] = useState(() =>
    getFindCaseSensitive(),
  );
  const [findMatches, setFindMatches] = useState<TextRange[]>([]);
  const [findMatchIndex, setFindMatchIndex] = useState(-1);
  const [findFocusToken, setFindFocusToken] = useState(0);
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

  function withEditorView(
    action: (view: {
      state: {
        doc: {
          descendants: (
            f: (node: { isText: boolean; text?: string }, pos: number) => void,
          ) => void;
        };
        selection: { from: number; to: number };
        tr: {
          insertText: (text: string, from: number, to?: number) => unknown;
          setSelection: (sel: unknown) => unknown;
        };
      };
      dispatch: (tr: unknown) => void;
      focus: () => void;
      editable: boolean;
    }) => void,
  ): boolean {
    const editor = get();
    if (!editor || loading) {
      return false;
    }
    let ok = false;
    editor.action((ctx) => {
      action(ctx.get(editorViewCtx) as never);
      ok = true;
    });
    return ok;
  }

  function readDocMatches(
    query: string,
    caseSensitive: boolean,
  ): TextRange[] {
    let matches: TextRange[] = [];
    withEditorView((view) => {
      const nodes: { text: string; pos: number }[] = [];
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text) {
          nodes.push({ text: node.text, pos });
        }
      });
      matches = collectTextMatches(nodes, query, { caseSensitive });
    });
    return matches;
  }

  function selectMatch(match: TextRange) {
    withEditorView((view) => {
      const selection = TextSelection.create(view.state.doc as never, match.from, match.to);
      view.dispatch(view.state.tr.setSelection(selection));
      view.focus();
    });
  }

  function refreshFindMatches(
    query: string,
    caseSensitive: boolean,
    preferFrom?: number,
  ): TextRange[] {
    const matches = readDocMatches(query, caseSensitive);
    setFindMatches(matches);
    if (matches.length === 0) {
      setFindMatchIndex(-1);
      return matches;
    }
    let from = preferFrom;
    if (from == null) {
      withEditorView((view) => {
        from = view.state.selection.from;
      });
    }
    const index = nextMatchIndex(matches, from ?? 0);
    setFindMatchIndex(index);
    if (index >= 0) {
      selectMatch(matches[index]!);
    }
    return matches;
  }

  function openFindBar(mode: "find" | "replace", seedQuery?: string) {
    if (lockedChrome) {
      return;
    }
    let seed = seedQuery ?? "";
    if (!seed) {
      const selected =
        window.getSelection()?.toString().replace(/\u00a0/g, " ").trim() ?? "";
      if (selected.length > 0 && !selected.includes("\n")) {
        seed = selected;
      }
    }
    setFindMode(mode);
    setFindOpen(true);
    setFindFocusToken((token) => token + 1);
    setSelectionToolbar(null);
    if (seed) {
      setFindQuery(seed);
      refreshFindMatches(seed, findCaseSensitive);
    } else if (findQuery) {
      refreshFindMatches(findQuery, findCaseSensitive);
    } else {
      setFindMatches([]);
      setFindMatchIndex(-1);
    }
  }

  function closeFindBar() {
    setFindOpen(false);
  }

  function handleFindNext() {
    if (findMatches.length === 0) {
      refreshFindMatches(findQuery, findCaseSensitive);
      return;
    }
    let from = 0;
    withEditorView((view) => {
      from = view.state.selection.to;
    });
    const index = nextMatchIndex(findMatches, from);
    setFindMatchIndex(index);
    if (index >= 0) {
      selectMatch(findMatches[index]!);
    }
  }

  function handleFindPrev() {
    if (findMatches.length === 0) {
      refreshFindMatches(findQuery, findCaseSensitive);
      return;
    }
    let from = 0;
    withEditorView((view) => {
      from = view.state.selection.from;
    });
    const index = prevMatchIndex(findMatches, from);
    setFindMatchIndex(index);
    if (index >= 0) {
      selectMatch(findMatches[index]!);
    }
  }

  function handleReplaceOne() {
    if (!isEditableNow() || findMatchIndex < 0) {
      return;
    }
    const current = findMatches[findMatchIndex];
    if (!current) {
      return;
    }
    notifyEditActivity();
    withEditorView((view) => {
      if (!view.editable) {
        return;
      }
      const tr = view.state.tr.insertText(replaceWith, current.from, current.to);
      view.dispatch(tr);
      view.focus();
    });
    const nextFrom = current.from + replaceWith.length;
    window.requestAnimationFrame(() => {
      const matches = refreshFindMatches(findQuery, findCaseSensitive, nextFrom);
      if (matches.length === 0) {
        setFindMatchIndex(-1);
      }
    });
  }

  function handleReplaceAll() {
    if (!isEditableNow() || findQuery.length === 0) {
      return;
    }
    const matches = readDocMatches(findQuery, findCaseSensitive);
    if (matches.length === 0) {
      setFindMatches([]);
      setFindMatchIndex(-1);
      return;
    }
    notifyEditActivity();
    withEditorView((view) => {
      if (!view.editable) {
        return;
      }
      let tr = view.state.tr;
      for (let i = matches.length - 1; i >= 0; i -= 1) {
        const match = matches[i]!;
        tr = tr.insertText(replaceWith, match.from, match.to) as typeof tr;
      }
      view.dispatch(tr);
      view.focus();
    });
    window.requestAnimationFrame(() => {
      refreshFindMatches(findQuery, findCaseSensitive);
    });
  }

  function handleContextMenuOpenChange(open: boolean) {
    contextMenuOpenRef.current = open;
    setContextMenuOpen(open);
    if (open) {
      setSelectionToolbar(null);
    }
  }

  const getHistoryControls = useCallback((): TextEditHistoryControls | null => {
    if (!isEditableNow()) {
      return {
        canUndo: false,
        canRedo: false,
        undo: () => undefined,
        redo: () => undefined,
      };
    }
    let canUndo = false;
    let canRedo = false;
    withEditorView((view) => {
      canUndo = undoDepth(view.state as never) > 0;
      canRedo = redoDepth(view.state as never) > 0;
    });
    return {
      canUndo,
      canRedo,
      undo: () => {
        runCommand((editor) =>
          editor.action(callCommand(undoCommand.key)),
        );
      },
      redo: () => {
        runCommand((editor) =>
          editor.action(callCommand(redoCommand.key)),
        );
      },
    };
  }, [loading, get, commandsEnabled]);

  const getExtraContextItems = useCallback(
    (cap: TextEditCapability): ContextMenuItem[] => {
      const items: ContextMenuItem[] = [
        {
          id: "find",
          label: translate("writing.find.find"),
          onSelect: () => openFindBar("find"),
        },
        {
          id: "replace",
          label: translate("writing.find.replace"),
          disabled: !isEditableNow(),
          onSelect: () => openFindBar("replace"),
        },
      ];
      if (!cap.hasSelection) {
        return items;
      }
      const text =
        window.getSelection()?.toString().replace(/\u00a0/g, " ").trim() ?? "";
      if (text.length < 1) {
        return items;
      }
      const matched = matchKnowledgeEntryBySelection(text, knowledgeEntries);
      if (matched && onOpenKnowledgeEntry) {
        items.push({
          id: "openInKnowledge",
          label: translate("writing.editor.openInKnowledge"),
          separatorBefore: true,
          onSelect: () => {
            onOpenKnowledgeEntry(matched.id);
          },
        });
      }
      if (onAddSelectionToChat) {
        items.push({
          id: "addToChat",
          label: translate("agent.selection.addToChat"),
          separatorBefore: !matched || !onOpenKnowledgeEntry,
          onSelect: () => {
            onAddSelectionToChat(text);
            window.getSelection()?.removeAllRanges();
          },
        });
      }
      return items;
    },
    [
      findCaseSensitive,
      findQuery,
      knowledgeEntries,
      lockedChrome,
      onAddSelectionToChat,
      onOpenKnowledgeEntry,
      translate,
    ],
  );

  useEffect(() => {
    setFindOpen(false);
    setFindQuery("");
    setReplaceWith("");
    setFindMatches([]);
    setFindMatchIndex(-1);
  }, [documentKey]);

  useEffect(() => {
    if (lockedChrome) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (isImeCompositionKeyEvent(event) || event.defaultPrevented) {
        return;
      }
      if (dialogLayerDepth() > 0) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) {
        return;
      }
      const root = rootElRef.current;
      const active = document.activeElement;
      if (
        root &&
        active &&
        !root.contains(active) &&
        (active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          (active instanceof HTMLElement && active.isContentEditable))
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "f" && !event.shiftKey) {
        event.preventDefault();
        openFindBar(findOpen && findMode === "replace" ? "replace" : "find");
        return;
      }
      if (key === "h" && !event.shiftKey) {
        event.preventDefault();
        openFindBar("replace");
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [lockedChrome, findOpen, findMode, findCaseSensitive, findQuery]);

  useEffect(() => {
    if (!onAddSelectionToChat || lockedChrome) {
      setSelectionToolbar(null);
      return;
    }

    function hideToolbar() {
      setSelectionToolbar(null);
    }

    function updateToolbar() {
      if (contextMenuOpenRef.current) {
        hideToolbar();
        return;
      }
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
    <TextEditContextMenu
      forceReadOnly={!isEditableNow()}
      getHistory={getHistoryControls}
      getExtraItems={getExtraContextItems}
      onOpenChange={handleContextMenuOpenChange}
    >
      {({ onContextMenu }) => (
    <div
      ref={rootElRef}
      className={`milkdown-chapter ${disabled ? "is-disabled" : ""}${
        !disabled && !initialAcceptDone ? " is-awaiting-accept" : ""
      }`}
      onBeforeInput={notifyEditActivity}
      onCompositionStart={notifyEditActivity}
      onCompositionEnd={notifyCompositionEnd}
      onContextMenu={onContextMenu}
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
      {findOpen ? (
        <EditorFindReplaceBar
          key={findFocusToken}
          mode={findMode}
          query={findQuery}
          replaceWith={replaceWith}
          caseSensitive={findCaseSensitive}
          matchIndex={findMatchIndex}
          matchCount={findMatches.length}
          replaceEnabled={isEditableNow()}
          onQueryChange={(value) => {
            setFindQuery(value);
            refreshFindMatches(value, findCaseSensitive);
          }}
          onReplaceWithChange={setReplaceWith}
          onCaseSensitiveChange={(value) => {
            setFindCaseSensitive(value);
            setAndPersistFindCaseSensitive(value);
            refreshFindMatches(findQuery, value);
          }}
          onFindNext={handleFindNext}
          onFindPrev={handleFindPrev}
          onReplace={handleReplaceOne}
          onReplaceAll={handleReplaceAll}
          onClose={closeFindBar}
          onShowReplace={() => setFindMode("replace")}
        />
      ) : null}
      <div
        className="milkdown-chapter__surface"
        aria-busy={lockedChrome && !disabled ? true : undefined}
      >
        <Milkdown />
      </div>
      {selectionToolbar && onAddSelectionToChat && !contextMenuOpen ? (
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
      )}
    </TextEditContextMenu>
  );
}

export function MilkdownChapterEditor(props: MilkdownChapterEditorProps) {
  return (
    <MilkdownProvider key={props.documentKey}>
      <MilkdownInner {...props} />
    </MilkdownProvider>
  );
}
