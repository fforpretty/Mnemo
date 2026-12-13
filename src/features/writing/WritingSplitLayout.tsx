import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useT } from "../../i18n";

const STORAGE_KEY = "opalus.writing.split-widths.v1";

/** Balanced defaults: side panes stay readable on wide screens. */
const DEFAULT_LEFT_PX = 300;
const DEFAULT_RIGHT_PX = 320;
const MIN_LEFT_PX = 200;
const MIN_RIGHT_PX = 240;
const MIN_CENTER_PX = 280;
const HANDLE_PX = 6;

type StoredWidths = {
  left: number;
  right: number;
};

type WritingSplitLayoutProps = {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
};

function readStoredWidths(): StoredWidths {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { left: DEFAULT_LEFT_PX, right: DEFAULT_RIGHT_PX };
    }
    const parsed = JSON.parse(raw) as Partial<StoredWidths>;
    const left =
      typeof parsed.left === "number" && Number.isFinite(parsed.left)
        ? parsed.left
        : DEFAULT_LEFT_PX;
    const right =
      typeof parsed.right === "number" && Number.isFinite(parsed.right)
        ? parsed.right
        : DEFAULT_RIGHT_PX;
    return { left, right };
  } catch {
    return { left: DEFAULT_LEFT_PX, right: DEFAULT_RIGHT_PX };
  }
}

function clampWidths(
  left: number,
  right: number,
  containerWidth: number,
): StoredWidths {
  if (containerWidth <= 0) {
    return {
      left: Math.max(MIN_LEFT_PX, left),
      right: Math.max(MIN_RIGHT_PX, right),
    };
  }

  const chrome = HANDLE_PX * 2;
  const available = Math.max(0, containerWidth - chrome);
  let nextLeft = Math.max(MIN_LEFT_PX, left);
  let nextRight = Math.max(MIN_RIGHT_PX, right);

  // Keep a usable center column.
  const maxSides = Math.max(MIN_CENTER_PX, available - MIN_CENTER_PX);
  if (nextLeft + nextRight > maxSides) {
    const scale = maxSides / (nextLeft + nextRight);
    nextLeft = Math.max(MIN_LEFT_PX, Math.floor(nextLeft * scale));
    nextRight = Math.max(MIN_RIGHT_PX, Math.floor(nextRight * scale));
    if (nextLeft + nextRight > maxSides) {
      nextRight = Math.max(MIN_RIGHT_PX, maxSides - nextLeft);
    }
  }

  return { left: nextLeft, right: nextRight };
}

export function WritingSplitLayout({
  left,
  center,
  right,
}: WritingSplitLayoutProps) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<StoredWidths>(() => readStoredWidths());
  const dragRef = useRef<{
    side: "left" | "right";
    startX: number;
    startLeft: number;
    startRight: number;
  } | null>(null);

  const persist = useCallback((next: StoredWidths) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / private-mode failures.
    }
  }, []);

  const applyClamped = useCallback(
    (leftPx: number, rightPx: number, shouldPersist: boolean) => {
      const width = rootRef.current?.clientWidth ?? 0;
      const next = clampWidths(leftPx, rightPx, width);
      setWidths(next);
      if (shouldPersist) {
        persist(next);
      }
    },
    [persist],
  );

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => {
      setWidths((prev) =>
        clampWidths(prev.left, prev.right, node.clientWidth),
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function onHandlePointerDown(
    side: "left" | "right",
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    dragRef.current = {
      side,
      startX: event.clientX,
      startLeft: widths.left,
      startRight: widths.right,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add("is-resizing-split");
  }

  function onHandlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const delta = event.clientX - drag.startX;
    if (drag.side === "left") {
      applyClamped(drag.startLeft + delta, drag.startRight, false);
    } else {
      applyClamped(drag.startLeft, drag.startRight - delta, false);
    }
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    document.body.classList.remove("is-resizing-split");
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be released.
    }
    setWidths((prev) => {
      const width = rootRef.current?.clientWidth ?? 0;
      const next = clampWidths(prev.left, prev.right, width);
      persist(next);
      return next;
    });
  }

  return (
    <div
      ref={rootRef}
      className="writing-split"
      style={
        {
          "--writing-split-left": `${widths.left}px`,
          "--writing-split-right": `${widths.right}px`,
        } as CSSProperties
      }
    >
      <div className="writing-split__pane writing-split__pane--left">{left}</div>

      <div
        className="writing-split__handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={t("writing.split.resizeVolumes")}
        tabIndex={0}
        onPointerDown={(event) => onHandlePointerDown("left", event)}
        onPointerMove={onHandlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            applyClamped(widths.left - 16, widths.right, true);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            applyClamped(widths.left + 16, widths.right, true);
          }
        }}
      />

      <div className="writing-split__pane writing-split__pane--center">
        {center}
      </div>

      <div
        className="writing-split__handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={t("writing.split.resizeProperties")}
        tabIndex={0}
        onPointerDown={(event) => onHandlePointerDown("right", event)}
        onPointerMove={onHandlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            applyClamped(widths.left, widths.right + 16, true);
          } else if (event.key === "ArrowRight") {
            event.preventDefault();
            applyClamped(widths.left, widths.right - 16, true);
          }
        }}
      />

      <div className="writing-split__pane writing-split__pane--right">
        {right}
      </div>
    </div>
  );
}
