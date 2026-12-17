import { useCallback, useState, type MouseEvent as ReactMouseEvent } from "react";

export type ContextMenuPosition = {
  open: boolean;
  x: number;
  y: number;
};

const CLOSED: ContextMenuPosition = { open: false, x: 0, y: 0 };

/**
 * Controlled context-menu open state. Callers pass `openAt` to onContextMenu
 * (preventDefault is applied so the WebView native menu does not appear).
 */
export function useContextMenu() {
  const [state, setState] = useState<ContextMenuPosition>(CLOSED);

  const openAt = useCallback(
    (event: ReactMouseEvent | MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setState({ open: true, x: event.clientX, y: event.clientY });
    },
    [],
  );

  const close = useCallback(() => {
    setState(CLOSED);
  }, []);

  return { ...state, openAt, close };
}
