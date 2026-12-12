import {
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import {
  getFocusableElements,
  pickInitialFocusElement,
  resolveTabWrapTarget,
  restoreFocus,
} from "./dialogFocus";
import {
  isTopDialogLayer,
  popDialogLayer,
  pushDialogLayer,
  resolveEscapeAction,
  type DialogLayerId,
} from "./dialogLayer";

type DialogBackdropProps = {
  children: ReactNode;
  /** Backdrop click (when enabled) and default Escape dismiss target. */
  onClose: () => void;
  /**
   * Escape handler. Defaults to `onClose`.
   * EditorLeaveDialog uses this for Stay without treating backdrop as dismissible.
   */
  onEscape?: () => void;
  /** When false, Escape is swallowed but does not dismiss. Default true. */
  escapeDismissible?: boolean;
  /** When false, clicking the scrim does not call `onClose`. Default true. */
  closeOnBackdropClick?: boolean;
  /** Optional explicit initial focus (overrides autofocus / first focusable). */
  initialFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Modal scrim + shared Escape / focus-trap / focus-restore for dialogs.
 * Closes on scrim only when press and release both start on the backdrop.
 */
export function DialogBackdrop({
  children,
  onClose,
  onEscape,
  escapeDismissible = true,
  closeOnBackdropClick = true,
  initialFocusRef,
}: DialogBackdropProps) {
  const pressedOnBackdropRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const layerIdRef = useRef<DialogLayerId | null>(null);
  const onCloseRef = useRef(onClose);
  const onEscapeRef = useRef(onEscape);
  const escapeDismissibleRef = useRef(escapeDismissible);
  onCloseRef.current = onClose;
  onEscapeRef.current = onEscape;
  escapeDismissibleRef.current = escapeDismissible;

  useEffect(() => {
    const layerId = pushDialogLayer();
    layerIdRef.current = layerId;
    const previouslyFocused = document.activeElement;

    const focusTarget =
      initialFocusRef?.current ??
      (rootRef.current ? pickInitialFocusElement(rootRef.current) : null);
    window.requestAnimationFrame(() => {
      focusTarget?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (!isTopDialogLayer(layerId)) {
        return;
      }

      if (event.key === "Escape") {
        const action = resolveEscapeAction({
          isTopLayer: true,
          escapeDismissible: escapeDismissibleRef.current,
        });
        if (action === "ignore") {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (action === "dismiss") {
          const escapeHandler = onEscapeRef.current ?? onCloseRef.current;
          escapeHandler();
        }
        return;
      }

      if (event.key !== "Tab" || !rootRef.current) {
        return;
      }

      const focusables = getFocusableElements(rootRef.current);
      const wrapTo = resolveTabWrapTarget(
        focusables,
        document.activeElement,
        event.shiftKey,
      );
      if (!wrapTo) {
        return;
      }
      event.preventDefault();
      wrapTo.focus();
    }

    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      popDialogLayer(layerId);
      layerIdRef.current = null;
      restoreFocus(previouslyFocused);
    };
    // Bind once per dialog open; dismiss handlers use refs for latest props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={rootRef}
      className="dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        pressedOnBackdropRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (
          closeOnBackdropClick &&
          event.target === event.currentTarget &&
          pressedOnBackdropRef.current
        ) {
          onClose();
        }
        pressedOnBackdropRef.current = false;
      }}
    >
      {children}
    </div>
  );
}
