import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Header } from "../components/header/Header";
import { Sidebar } from "../components/sidebar/Sidebar";
import { WindowBar } from "../components/window/WindowBar";
import { useLocale } from "../i18n";
import { getNavItem } from "../navigation/navItems";
import type { AppPage } from "../navigation/types";
import { agentColumnClassName, appShellRootClass } from "./appShellAgent";

const AGENT_WIDTH_STORAGE_KEY = "opalus.agent.width.v1";
const AGENT_DEFAULT_WIDTH = 320;
const AGENT_MIN_WIDTH = 264;
const AGENT_MAX_WIDTH = 520;

function readAgentWidth(): number {
  try {
    const raw = localStorage.getItem(AGENT_WIDTH_STORAGE_KEY);
    if (!raw) {
      return AGENT_DEFAULT_WIDTH;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      return AGENT_DEFAULT_WIDTH;
    }
    return Math.min(AGENT_MAX_WIDTH, Math.max(AGENT_MIN_WIDTH, value));
  } catch {
    return AGENT_DEFAULT_WIDTH;
  }
}

type AppShellProps = {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  navigationLocked?: boolean;
  /** Always-mounted Global Agent panel. */
  agentPanel: ReactNode;
  children: ReactNode;
};

export function AppShell({
  activePage,
  onNavigate,
  navigationLocked = false,
  agentPanel,
  children,
}: AppShellProps) {
  const { locale, t } = useLocale();
  const item = getNavItem(activePage, locale);
  const rootRef = useRef<HTMLDivElement>(null);
  const [agentWidth, setAgentWidth] = useState<number>(() => readAgentWidth());
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const persist = useCallback((next: number) => {
    try {
      localStorage.setItem(AGENT_WIDTH_STORAGE_KEY, String(next));
    } catch {
      // Ignore quota / private-mode failures.
    }
  }, []);

  const clampForViewport = useCallback((width: number) => {
    const viewport = rootRef.current?.clientWidth ?? window.innerWidth;
    const sideReserve = 720;
    const maxByViewport = Math.max(AGENT_MIN_WIDTH, viewport - sideReserve);
    return Math.min(
      AGENT_MAX_WIDTH,
      maxByViewport,
      Math.max(AGENT_MIN_WIDTH, width),
    );
  }, []);

  const applyWidth = useCallback(
    (width: number, shouldPersist: boolean) => {
      const next = clampForViewport(width);
      setAgentWidth(next);
      if (shouldPersist) {
        persist(next);
      }
    },
    [clampForViewport, persist],
  );

  useEffect(() => {
    function onResize() {
      setAgentWidth((prev) => clampForViewport(prev));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clampForViewport]);

  function onResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startWidth: agentWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.classList.add("is-resizing-agent");
  }

  function onResizePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    // Dragging the left edge leftwards widens the agent column.
    applyWidth(drag.startWidth - (event.clientX - drag.startX), false);
  }

  function onResizePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    document.body.classList.remove("is-resizing-agent");
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be released.
    }
    setAgentWidth((prev) => {
      const next = clampForViewport(prev);
      persist(next);
      return next;
    });
  }

  return (
    <div className="app-window">
      <WindowBar />
      <div
        ref={rootRef}
        className={appShellRootClass()}
        style={
          { "--agent-panel-width": `${agentWidth}px` } as CSSProperties
        }
      >
      <Sidebar
        activePage={activePage}
        onNavigate={onNavigate}
        navigationLocked={navigationLocked}
      />
      <div className="app-shell__main">
        <Header item={item} />
        <main className="app-shell__content">{children}</main>
      </div>
      <div className={agentColumnClassName()}>
        <div
          className="agent-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("agent.workspace.resize")}
          tabIndex={0}
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
          onPointerCancel={onResizePointerUp}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              applyWidth(agentWidth + 24, true);
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              applyWidth(agentWidth - 24, true);
            }
          }}
        />
        {agentPanel}
      </div>
      </div>
    </div>
  );
}
