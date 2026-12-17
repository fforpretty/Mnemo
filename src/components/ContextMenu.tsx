import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";

export type ContextMenuItem = {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
};

export type ContextMenuProps = {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  /** Accessible label for the menu. */
  ariaLabel?: string;
};

const VIEWPORT_PAD = 8;

/**
 * Non-modal floating action menu (portal). Does not use DialogBackdrop /
 * dialogLayer — Escape closes only this menu.
 */
export function ContextMenu({
  open,
  x,
  y,
  items,
  onClose,
  ariaLabel,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open || !menuRef.current) {
      return;
    }
    const el = menuRef.current;
    const rect = el.getBoundingClientRect();
    let nextX = x;
    let nextY = y;
    if (nextX + rect.width > window.innerWidth - VIEWPORT_PAD) {
      nextX = Math.max(VIEWPORT_PAD, window.innerWidth - rect.width - VIEWPORT_PAD);
    }
    if (nextY + rect.height > window.innerHeight - VIEWPORT_PAD) {
      nextY = Math.max(VIEWPORT_PAD, window.innerHeight - rect.height - VIEWPORT_PAD);
    }
    if (nextX < VIEWPORT_PAD) {
      nextX = VIEWPORT_PAD;
    }
    if (nextY < VIEWPORT_PAD) {
      nextY = VIEWPORT_PAD;
    }
    el.style.left = `${nextX}px`;
    el.style.top = `${nextY}px`;
  }, [open, x, y, items]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) {
        return;
      }
      onCloseRef.current();
    }
    function onScroll() {
      onCloseRef.current();
    }
    function onBlur() {
      onCloseRef.current();
    }
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !menuRef.current) {
      return;
    }
    const first = menuRef.current.querySelector<HTMLButtonElement>(
      ".context-menu__item:not(:disabled)",
    );
    first?.focus();
  }, [open, items]);

  if (!open || items.length === 0) {
    return null;
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        ".context-menu__item:not(:disabled)",
      ) ?? [],
    );
    if (buttons.length === 0) {
      return;
    }
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = buttons[(index + 1 + buttons.length) % buttons.length];
      next?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const prev = buttons[(index - 1 + buttons.length) % buttons.length];
      prev?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  }

  function onItemMouseDown(event: ReactMouseEvent) {
    // Keep editor selection while activating a menu item.
    event.preventDefault();
  }

  function onItemClick(item: ContextMenuItem) {
    if (item.disabled) {
      return;
    }
    onClose();
    item.onSelect();
  }

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: x, top: y }}
      role="menu"
      aria-labelledby={ariaLabel ? undefined : labelId}
      aria-label={ariaLabel}
      onKeyDown={onMenuKeyDown}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      {!ariaLabel ? (
        <span id={labelId} className="visually-hidden">
          Menu
        </span>
      ) : null}
      {items.map((item) => (
        <div key={item.id}>
          {item.separatorBefore ? (
            <div className="context-menu__separator" role="separator" />
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={
              item.danger
                ? "context-menu__item context-menu__item--danger"
                : "context-menu__item"
            }
            disabled={item.disabled}
            onMouseDown={onItemMouseDown}
            onClick={() => onItemClick(item)}
          >
            {item.label}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
