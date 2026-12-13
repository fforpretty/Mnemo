import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

const WRITING_STORAGE_KEY = "opalus.writing.split-widths.v1";

/** Editor-first defaults: quieter side rails on wide screens. */
const DEFAULT_LEFT_PX = 260;
const DEFAULT_RIGHT_PX = 280;
const MIN_LEFT_PX = 200;
const MIN_RIGHT_PX = 240;
const MIN_CENTER_PX = 280;
const HANDLE_PX = 6;

type StoredWidths = {
  left: number;
  right: number;
};

export type WritingSplitLayoutProps = {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
  /** When true, hide the outline (volumes) pane and its resize handle. */
  leftCollapsed?: boolean;
  /** When true, hide the properties pane and its resize handle. */
  rightCollapsed?: boolean;
  /** Persist key; defaults to the writing workspace key. */
  storageKey?: string;
  defaultLeftPx?: number;
  defaultRightPx?: number;
  minLeftPx?: number;
  minRightPx?: number;
  minCenterPx?: number;
  resizeLeftLabel: string;
  resizeRightLabel: string;
};

function readStoredWidths(
  storageKey: string,
  defaultLeft: number,
  defaultRight: number,
): StoredWidths {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return { left: defaultLeft, right: defaultRight };
    }
    const parsed = JSON.parse(raw) as Partial<StoredWidths>;
    const left =
      typeof parsed.left === "number" && Number.isFinite(parsed.left)
        ? parsed.left
        : defaultLeft;
    const right =
      typeof parsed.right === "number" && Number.isFinite(parsed.right)
        ? parsed.right
        : defaultRight;
    return { left, right };
  } catch {
    return { left: defaultLeft, right: defaultRight };
  }
}

function clampWidths(
  left: number,
  right: number,
  containerWidth: number,
  leftCollapsed: boolean,
  rightCollapsed: boolean,
  minLeft: number,
  minRight: number,
  minCenter: number,
): StoredWidths {
  if (containerWidth <= 0) {
    return {
      left: Math.max(minLeft, left),
      right: Math.max(minRight, right),
    };
  }

  const handleCount = (leftCollapsed ? 0 : 1) + (rightCollapsed ? 0 : 1);
  const chrome = HANDLE_PX * handleCount;
  const available = Math.max(0, containerWidth - chrome);
  let nextLeft = Math.max(minLeft, left);
  let nextRight = Math.max(minRight, right);

  if (leftCollapsed && rightCollapsed) {
    return { left: nextLeft, right: nextRight };
  }

  if (leftCollapsed) {
    const maxRight = Math.max(minRight, available - minCenter);
    nextRight = Math.min(nextRight, maxRight);
    return { left: nextLeft, right: nextRight };
  }

  if (rightCollapsed) {
    const maxLeft = Math.max(minLeft, available - minCenter);
    nextLeft = Math.min(nextLeft, maxLeft);
    return { left: nextLeft, right: nextRight };
  }

  // Keep a usable center column.
  const maxSides = Math.max(minCenter, available - minCenter);
  if (nextLeft + nextRight > maxSides) {
    const scale = maxSides / (nextLeft + nextRight);
    nextLeft = Math.max(minLeft, Math.floor(nextLeft * scale));
    nextRight = Math.max(minRight, Math.floor(nextRight * scale));
    if (nextLeft + nextRight > maxSides) {
      nextRight = Math.max(minRight, maxSides - nextLeft);
    }
  }

  return { left: nextLeft, right: nextRight };
}

export function WritingSplitLayout({
  left,
  center,
  right,
  leftCollapsed = false,
  rightCollapsed = false,
  storageKey = WRITING_STORAGE_KEY,
  defaultLeftPx = DEFAULT_LEFT_PX,
  defaultRightPx = DEFAULT_RIGHT_PX,
  minLeftPx = MIN_LEFT_PX,
  minRightPx = MIN_RIGHT_PX,
  minCenterPx = MIN_CENTER_PX,
  resizeLeftLabel,
  resizeRightLabel,
}: WritingSplitLayoutProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<StoredWidths>(() =>
    readStoredWidths(storageKey, defaultLeftPx, defaultRightPx),
  );
  const dragRef = useRef<{
    side: "left" | "right";
    startX: number;
    startLeft: number;
    startRight: number;
  } | null>(null);
  const leftCollapsedRef = useRef(leftCollapsed);
  const rightCollapsedRef = useRef(rightCollapsed);
  const limitsRef = useRef({ minLeftPx, minRightPx, minCenterPx });
  leftCollapsedRef.current = leftCollapsed;
  rightCollapsedRef.current = rightCollapsed;
  limitsRef.current = { minLeftPx, minRightPx, minCenterPx };

  const persist = useCallback(
    (next: StoredWidths) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore quota / private-mode failures.
      }
    },
    [storageKey],
  );

  const applyClamped = useCallback(
    (leftPx: number, rightPx: number, shouldPersist: boolean) => {
      const width = rootRef.current?.clientWidth ?? 0;
      const limits = limitsRef.current;
      const next = clampWidths(
        leftPx,
        rightPx,
        width,
        leftCollapsedRef.current,
        rightCollapsedRef.current,
        limits.minLeftPx,
        limits.minRightPx,
        limits.minCenterPx,
      );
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
      const limits = limitsRef.current;
      setWidths((prev) =>
        clampWidths(
          prev.left,
          prev.right,
          node.clientWidth,
          leftCollapsedRef.current,
          rightCollapsedRef.current,
          limits.minLeftPx,
          limits.minRightPx,
          limits.minCenterPx,
        ),
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const width = rootRef.current?.clientWidth ?? 0;
    setWidths((prev) =>
      clampWidths(
        prev.left,
        prev.right,
        width,
        leftCollapsed,
        rightCollapsed,
        minLeftPx,
        minRightPx,
        minCenterPx,
      ),
    );
  }, [leftCollapsed, rightCollapsed, minLeftPx, minRightPx, minCenterPx]);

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
      const limits = limitsRef.current;
      const next = clampWidths(
        prev.left,
        prev.right,
        width,
        leftCollapsedRef.current,
        rightCollapsedRef.current,
        limits.minLeftPx,
        limits.minRightPx,
        limits.minCenterPx,
      );
      persist(next);
      return next;
    });
  }

  const rootClass = [
    "writing-split",
    leftCollapsed ? "writing-split--outline-collapsed" : null,
    rightCollapsed ? "writing-split--properties-collapsed" : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rootRef}
      className={rootClass}
      style={
        {
          "--writing-split-left": `${widths.left}px`,
          "--writing-split-right": `${widths.right}px`,
        } as CSSProperties
      }
    >
      {!leftCollapsed ? (
        <>
          <div className="writing-split__pane writing-split__pane--left">
            {left}
          </div>

          <div
            className="writing-split__handle"
            role="separator"
            aria-orientation="vertical"
            aria-label={resizeLeftLabel}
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
        </>
      ) : null}

      <div className="writing-split__pane writing-split__pane--center">
        {center}
      </div>

      {!rightCollapsed ? (
        <>
          <div
            className="writing-split__handle"
            role="separator"
            aria-orientation="vertical"
            aria-label={resizeRightLabel}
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
        </>
      ) : null}
    </div>
  );
}
