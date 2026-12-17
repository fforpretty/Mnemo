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
const DEFAULT_FAR_RIGHT_PX = 360;
const MIN_LEFT_PX = 200;
const MIN_RIGHT_PX = 240;
const MIN_FAR_RIGHT_PX = 280;
const MIN_CENTER_PX = 280;
const HANDLE_PX = 6;

type StoredWidths = {
  left: number;
  right: number;
  farRight: number;
};

type DragSide = "left" | "right" | "farRight";

export type WritingSplitLayoutProps = {
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
  /** Optional fourth pane (e.g. Knowledge relationship graph). */
  farRight?: ReactNode;
  /** When true, hide the left pane and its resize handle. */
  leftCollapsed?: boolean;
  /** When true, hide the center pane. */
  centerCollapsed?: boolean;
  /** When true, hide the right pane and its resize handle. */
  rightCollapsed?: boolean;
  /** When true, hide the far-right pane and its resize handle. */
  farRightCollapsed?: boolean;
  /** Persist key; defaults to the writing workspace key. */
  storageKey?: string;
  defaultLeftPx?: number;
  defaultRightPx?: number;
  defaultFarRightPx?: number;
  minLeftPx?: number;
  minRightPx?: number;
  minFarRightPx?: number;
  minCenterPx?: number;
  resizeLeftLabel: string;
  resizeRightLabel: string;
  resizeFarRightLabel?: string;
};

function readStoredWidths(
  storageKey: string,
  defaultLeft: number,
  defaultRight: number,
  defaultFarRight: number,
): StoredWidths {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return {
        left: defaultLeft,
        right: defaultRight,
        farRight: defaultFarRight,
      };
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
    const farRight =
      typeof parsed.farRight === "number" && Number.isFinite(parsed.farRight)
        ? parsed.farRight
        : defaultFarRight;
    return { left, right, farRight };
  } catch {
    return {
      left: defaultLeft,
      right: defaultRight,
      farRight: defaultFarRight,
    };
  }
}

function countHandles(options: {
  leftOpen: boolean;
  centerOpen: boolean;
  rightOpen: boolean;
  farRightOpen: boolean;
}): number {
  const { leftOpen, centerOpen, rightOpen, farRightOpen } = options;
  let count = 0;
  // Handle between left and next open pane
  if (leftOpen && (centerOpen || rightOpen || farRightOpen)) {
    count += 1;
  }
  // Handle between center and next open pane
  if (centerOpen && (rightOpen || farRightOpen)) {
    count += 1;
  }
  // Handle between right and farRight
  if (rightOpen && farRightOpen) {
    count += 1;
  }
  return count;
}

/**
 * Prefer center as the flex pane; if collapsed, fall through to right, farRight, then left.
 */
function resolveFlexPane(options: {
  leftOpen: boolean;
  centerOpen: boolean;
  rightOpen: boolean;
  farRightOpen: boolean;
}): "left" | "center" | "right" | "farRight" | null {
  if (options.centerOpen) {
    return "center";
  }
  if (options.rightOpen) {
    return "right";
  }
  if (options.farRightOpen) {
    return "farRight";
  }
  if (options.leftOpen) {
    return "left";
  }
  return null;
}

function clampWidths(
  widths: StoredWidths,
  containerWidth: number,
  options: {
    leftOpen: boolean;
    centerOpen: boolean;
    rightOpen: boolean;
    farRightOpen: boolean;
    minLeft: number;
    minRight: number;
    minFarRight: number;
    minCenter: number;
  },
): StoredWidths {
  const {
    leftOpen,
    centerOpen,
    rightOpen,
    farRightOpen,
    minLeft,
    minRight,
    minFarRight,
    minCenter,
  } = options;

  let nextLeft = Math.max(minLeft, widths.left);
  let nextRight = Math.max(minRight, widths.right);
  let nextFarRight = Math.max(minFarRight, widths.farRight);

  if (containerWidth <= 0) {
    return { left: nextLeft, right: nextRight, farRight: nextFarRight };
  }

  const handleCount = countHandles({
    leftOpen,
    centerOpen,
    rightOpen,
    farRightOpen,
  });
  const chrome = HANDLE_PX * handleCount;
  const available = Math.max(0, containerWidth - chrome);
  const flexPane = resolveFlexPane({
    leftOpen,
    centerOpen,
    rightOpen,
    farRightOpen,
  });

  // Sum fixed (non-flex) open panes; leave room for flex min.
  const flexMin =
    flexPane === "center"
      ? minCenter
      : flexPane === "left"
        ? minLeft
        : flexPane === "right"
          ? minRight
          : flexPane === "farRight"
            ? minFarRight
            : 0;

  let fixedSum = 0;
  if (leftOpen && flexPane !== "left") {
    fixedSum += nextLeft;
  }
  if (rightOpen && flexPane !== "right") {
    fixedSum += nextRight;
  }
  if (farRightOpen && flexPane !== "farRight") {
    fixedSum += nextFarRight;
  }

  const maxFixed = Math.max(0, available - flexMin);
  if (fixedSum > maxFixed && fixedSum > 0) {
    const scale = maxFixed / fixedSum;
    if (leftOpen && flexPane !== "left") {
      nextLeft = Math.max(minLeft, Math.floor(nextLeft * scale));
    }
    if (rightOpen && flexPane !== "right") {
      nextRight = Math.max(minRight, Math.floor(nextRight * scale));
    }
    if (farRightOpen && flexPane !== "farRight") {
      nextFarRight = Math.max(minFarRight, Math.floor(nextFarRight * scale));
    }
    // Final trim if still over.
    fixedSum = 0;
    if (leftOpen && flexPane !== "left") {
      fixedSum += nextLeft;
    }
    if (rightOpen && flexPane !== "right") {
      fixedSum += nextRight;
    }
    if (farRightOpen && flexPane !== "farRight") {
      fixedSum += nextFarRight;
    }
    if (fixedSum > maxFixed) {
      const overflow = fixedSum - maxFixed;
      if (farRightOpen && flexPane !== "farRight") {
        nextFarRight = Math.max(minFarRight, nextFarRight - overflow);
      } else if (rightOpen && flexPane !== "right") {
        nextRight = Math.max(minRight, nextRight - overflow);
      } else if (leftOpen && flexPane !== "left") {
        nextLeft = Math.max(minLeft, nextLeft - overflow);
      }
    }
  }

  return { left: nextLeft, right: nextRight, farRight: nextFarRight };
}

function paneStyle(
  pane: "left" | "center" | "right" | "farRight",
  flexPane: "left" | "center" | "right" | "farRight" | null,
  widths: StoredWidths,
): CSSProperties {
  if (pane === flexPane) {
    return { flex: "1 1 auto", width: "auto", minWidth: 0 };
  }
  if (pane === "left") {
    return {
      flex: `0 0 ${widths.left}px`,
      width: `${widths.left}px`,
    };
  }
  if (pane === "right") {
    return {
      flex: `0 0 ${widths.right}px`,
      width: `${widths.right}px`,
    };
  }
  if (pane === "farRight") {
    return {
      flex: `0 0 ${widths.farRight}px`,
      width: `${widths.farRight}px`,
    };
  }
  // center when not flex (shouldn't render when collapsed)
  return { flex: "1 1 auto", width: "auto", minWidth: 0 };
}

export function WritingSplitLayout({
  left,
  center,
  right,
  farRight,
  leftCollapsed = false,
  centerCollapsed = false,
  rightCollapsed = false,
  farRightCollapsed = false,
  storageKey = WRITING_STORAGE_KEY,
  defaultLeftPx = DEFAULT_LEFT_PX,
  defaultRightPx = DEFAULT_RIGHT_PX,
  defaultFarRightPx = DEFAULT_FAR_RIGHT_PX,
  minLeftPx = MIN_LEFT_PX,
  minRightPx = MIN_RIGHT_PX,
  minFarRightPx = MIN_FAR_RIGHT_PX,
  minCenterPx = MIN_CENTER_PX,
  resizeLeftLabel,
  resizeRightLabel,
  resizeFarRightLabel,
}: WritingSplitLayoutProps) {
  const hasFarRight = farRight != null;
  const leftOpen = !leftCollapsed;
  const centerOpen = !centerCollapsed;
  const rightOpen = !rightCollapsed;
  const farRightOpen = hasFarRight && !farRightCollapsed;

  const rootRef = useRef<HTMLDivElement>(null);
  const [widths, setWidths] = useState<StoredWidths>(() =>
    readStoredWidths(
      storageKey,
      defaultLeftPx,
      defaultRightPx,
      defaultFarRightPx,
    ),
  );
  const dragRef = useRef<{
    side: DragSide;
    startX: number;
    start: StoredWidths;
  } | null>(null);
  const openRef = useRef({ leftOpen, centerOpen, rightOpen, farRightOpen });
  const limitsRef = useRef({
    minLeftPx,
    minRightPx,
    minFarRightPx,
    minCenterPx,
  });
  openRef.current = { leftOpen, centerOpen, rightOpen, farRightOpen };
  limitsRef.current = {
    minLeftPx,
    minRightPx,
    minFarRightPx,
    minCenterPx,
  };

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
    (next: StoredWidths, shouldPersist: boolean) => {
      const width = rootRef.current?.clientWidth ?? 0;
      const limits = limitsRef.current;
      const open = openRef.current;
      const clamped = clampWidths(next, width, {
        ...open,
        minLeft: limits.minLeftPx,
        minRight: limits.minRightPx,
        minFarRight: limits.minFarRightPx,
        minCenter: limits.minCenterPx,
      });
      setWidths(clamped);
      if (shouldPersist) {
        persist(clamped);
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
      const open = openRef.current;
      setWidths((prev) =>
        clampWidths(prev, node.clientWidth, {
          ...open,
          minLeft: limits.minLeftPx,
          minRight: limits.minRightPx,
          minFarRight: limits.minFarRightPx,
          minCenter: limits.minCenterPx,
        }),
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const width = rootRef.current?.clientWidth ?? 0;
    setWidths((prev) =>
      clampWidths(prev, width, {
        leftOpen,
        centerOpen,
        rightOpen,
        farRightOpen,
        minLeft: minLeftPx,
        minRight: minRightPx,
        minFarRight: minFarRightPx,
        minCenter: minCenterPx,
      }),
    );
  }, [
    leftOpen,
    centerOpen,
    rightOpen,
    farRightOpen,
    minLeftPx,
    minRightPx,
    minFarRightPx,
    minCenterPx,
  ]);

  function onHandlePointerDown(
    side: DragSide,
    event: ReactPointerEvent<HTMLDivElement>,
  ) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    dragRef.current = {
      side,
      startX: event.clientX,
      start: { ...widths },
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
      applyClamped(
        {
          ...drag.start,
          left: drag.start.left + delta,
        },
        false,
      );
    } else if (drag.side === "right") {
      // Handle left of right pane: drag right grows right when center is flex
      // (moving handle left shrinks right). Match previous 3-pane behavior.
      applyClamped(
        {
          ...drag.start,
          right: drag.start.right - delta,
        },
        false,
      );
    } else {
      applyClamped(
        {
          ...drag.start,
          farRight: drag.start.farRight - delta,
        },
        false,
      );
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
      const open = openRef.current;
      const next = clampWidths(prev, width, {
        ...open,
        minLeft: limits.minLeftPx,
        minRight: limits.minRightPx,
        minFarRight: limits.minFarRightPx,
        minCenter: limits.minCenterPx,
      });
      persist(next);
      return next;
    });
  }

  const flexPane = resolveFlexPane({
    leftOpen,
    centerOpen,
    rightOpen,
    farRightOpen,
  });

  const rootClass = [
    "writing-split",
    leftCollapsed ? "writing-split--outline-collapsed" : null,
    centerCollapsed ? "writing-split--center-collapsed" : null,
    rightCollapsed ? "writing-split--properties-collapsed" : null,
    hasFarRight && farRightCollapsed
      ? "writing-split--far-right-collapsed"
      : null,
    hasFarRight ? "writing-split--has-far-right" : null,
  ]
    .filter(Boolean)
    .join(" ");

  const showLeftHandle =
    leftOpen && (centerOpen || rightOpen || farRightOpen);
  const showCenterHandle = centerOpen && (rightOpen || farRightOpen);
  const showRightHandle = rightOpen && farRightOpen;

  return (
    <div
      ref={rootRef}
      className={rootClass}
      style={
        {
          "--writing-split-left": `${widths.left}px`,
          "--writing-split-right": `${widths.right}px`,
          "--writing-split-far-right": `${widths.farRight}px`,
        } as CSSProperties
      }
    >
      {/* Keep the left pane mounted while collapsed so Agent-driven reloads
          still land; CSS/grid hides it via writing-split--outline-collapsed. */}
      <div
        className="writing-split__pane writing-split__pane--left"
        style={
          leftOpen
            ? paneStyle("left", flexPane, widths)
            : { display: "none" }
        }
        hidden={!leftOpen}
        aria-hidden={!leftOpen}
      >
        {left}
      </div>

      {showLeftHandle ? (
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
              applyClamped({ ...widths, left: widths.left - 16 }, true);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              applyClamped({ ...widths, left: widths.left + 16 }, true);
            }
          }}
        />
      ) : null}

      {centerOpen ? (
        <div
          className="writing-split__pane writing-split__pane--center"
          style={paneStyle("center", flexPane, widths)}
        >
          {center}
        </div>
      ) : null}

      {showCenterHandle ? (
        <div
          className="writing-split__handle"
          role="separator"
          aria-orientation="vertical"
          aria-label={
            rightOpen
              ? resizeRightLabel
              : (resizeFarRightLabel ?? resizeRightLabel)
          }
          tabIndex={0}
          onPointerDown={(event) =>
            onHandlePointerDown(rightOpen ? "right" : "farRight", event)
          }
          onPointerMove={onHandlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              if (rightOpen) {
                applyClamped({ ...widths, right: widths.right + 16 }, true);
              } else {
                applyClamped(
                  { ...widths, farRight: widths.farRight + 16 },
                  true,
                );
              }
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              if (rightOpen) {
                applyClamped({ ...widths, right: widths.right - 16 }, true);
              } else {
                applyClamped(
                  { ...widths, farRight: widths.farRight - 16 },
                  true,
                );
              }
            }
          }}
        />
      ) : null}

      {rightOpen ? (
        <div
          className="writing-split__pane writing-split__pane--right"
          style={paneStyle("right", flexPane, widths)}
        >
          {right}
        </div>
      ) : null}

      {showRightHandle ? (
        <div
          className="writing-split__handle"
          role="separator"
          aria-orientation="vertical"
          aria-label={resizeFarRightLabel ?? resizeRightLabel}
          tabIndex={0}
          onPointerDown={(event) => onHandlePointerDown("farRight", event)}
          onPointerMove={onHandlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              applyClamped(
                { ...widths, farRight: widths.farRight + 16 },
                true,
              );
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              applyClamped(
                { ...widths, farRight: widths.farRight - 16 },
                true,
              );
            }
          }}
        />
      ) : null}

      {farRightOpen ? (
        <div
          className="writing-split__pane writing-split__pane--far-right"
          style={paneStyle("farRight", flexPane, widths)}
        >
          {farRight}
        </div>
      ) : null}
    </div>
  );
}
