import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useT } from "../i18n";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import {
  buildTextEditMenuItems,
  resolveTextEditTarget,
  runTextEditAction,
  type TextEditCapability,
} from "./textEditActions";
import { useContextMenu } from "./useContextMenu";

export type TextEditHistoryControls = {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
};

type TextEditContextMenuProps = {
  /** When true, paste/cut are disabled even if the DOM field looks writable. */
  forceReadOnly?: boolean;
  /** Optional undo/redo shown above cut/copy/paste (evaluated when the menu opens). */
  getHistory?: () => TextEditHistoryControls | null;
  /**
   * Extra items after cut/copy/paste/selectAll (e.g. Add to chat).
   * Built at open time so handlers can capture the current selection.
   */
  getExtraItems?: (cap: TextEditCapability) => ContextMenuItem[];
  onOpenChange?: (open: boolean) => void;
  children: (handlers: {
    onContextMenu: (event: ReactMouseEvent) => void;
    menuOpen: boolean;
  }) => ReactNode;
};

/**
 * Host for cut/copy/paste/selectAll on a text editing surface.
 * Captures the edit target at open time so menu actions still hit the field
 * after the menu steals focus.
 */
export function TextEditContextMenu({
  forceReadOnly = false,
  getHistory,
  getExtraItems,
  onOpenChange,
  children,
}: TextEditContextMenuProps) {
  const t = useT();
  const { open, x, y, openAt, close } = useContextMenu();
  const capRef = useRef<TextEditCapability | null>(null);
  const [items, setItems] = useState<ContextMenuItem[]>([]);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    onOpenChangeRef.current?.(open);
  }, [open]);

  const onContextMenu = useCallback(
    (event: ReactMouseEvent) => {
      // Always suppress the WebView native menu on wired surfaces.
      event.preventDefault();
      const cap = resolveTextEditTarget(event.target);
      if (!cap.kind) {
        return;
      }
      // Prefer keeping an existing selection; focus without scrolling.
      if (cap.element && document.activeElement !== cap.element) {
        cap.element.focus({ preventScroll: true });
      }
      capRef.current = cap;
      const history = getHistory?.() ?? null;
      const historyItems: ContextMenuItem[] = history
        ? [
            {
              id: "undo",
              label: t("common.undo"),
              disabled: !history.canUndo || forceReadOnly,
              onSelect: () => history.undo(),
            },
            {
              id: "redo",
              label: t("common.redo"),
              disabled: !history.canRedo || forceReadOnly,
              onSelect: () => history.redo(),
            },
          ]
        : [];
      const built = buildTextEditMenuItems(
        cap,
        {
          cut: t("common.cut"),
          copy: t("common.copy"),
          paste: t("common.paste"),
          selectAll: t("common.selectAll"),
        },
        { forceReadOnly },
      );
      const extras = getExtraItems?.(cap) ?? [];
      if (
        historyItems.length === 0 &&
        built.length === 0 &&
        extras.length === 0
      ) {
        return;
      }
      const mapped: ContextMenuItem[] = built.map((item, index) => ({
        id: item.id,
        label: item.label,
        disabled: item.disabled,
        separatorBefore:
          item.separatorBefore ||
          (index === 0 && historyItems.length > 0),
        onSelect: () => {
          const current = capRef.current;
          if (!current) {
            return;
          }
          void runTextEditAction(item.id, current);
        },
      }));
      if (extras.length > 0 && (mapped.length > 0 || historyItems.length > 0)) {
        extras[0] = { ...extras[0]!, separatorBefore: true };
      }
      setItems([...historyItems, ...mapped, ...extras]);
      openAt(event);
    },
    [forceReadOnly, getExtraItems, getHistory, openAt, t],
  );

  return (
    <>
      {children({ onContextMenu, menuOpen: open })}
      <ContextMenu
        open={open}
        x={x}
        y={y}
        items={items}
        onClose={close}
        ariaLabel={t("common.editMenu")}
      />
    </>
  );
}
