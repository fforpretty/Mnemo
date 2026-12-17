import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { OpalusMark } from "../brand/OpalusMark";
import { ShellPanelToggles } from "../../layouts/ShellPanelToggles";

export function WindowBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    const window = getCurrentWindow();

    async function syncMaximized() {
      try {
        const value = await window.isMaximized();
        if (active) {
          setMaximized(value);
        }
      } catch {
        // Ignore when running outside Tauri / without window ACL.
      }
    }

    void syncMaximized();

    const unlistenPromise = window.onResized(() => {
      void syncMaximized();
    });

    return () => {
      active = false;
      void unlistenPromise.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);

  async function minimize() {
    await getCurrentWindow().minimize();
  }

  async function toggleMaximize() {
    const window = getCurrentWindow();
    await window.toggleMaximize();
    setMaximized(await window.isMaximized());
  }

  async function close() {
    await getCurrentWindow().close();
  }

  return (
    <header className="window-bar">
      {/* Drag only on non-control regions — nesting buttons inside a drag
          region swallows clicks on Windows WebView2. */}
      <div className="window-bar__drag" data-tauri-drag-region>
        <div className="window-bar__brand" data-tauri-drag-region>
          <span className="window-bar__mark" aria-hidden="true">
            <OpalusMark />
          </span>
          <span className="window-bar__name">OPALUS</span>
        </div>
      </div>
      <div className="window-bar__controls">
        <ShellPanelToggles variant="window" />
        <span className="window-bar__controls-sep" aria-hidden="true" />
        <button
          type="button"
          className="window-bar__control"
          aria-label="最小化"
          onClick={() => void minimize()}
        >
          <span aria-hidden="true">−</span>
        </button>
        <button
          type="button"
          className="window-bar__control"
          aria-label={maximized ? "还原" : "最大化"}
          onClick={() => void toggleMaximize()}
        >
          <span aria-hidden="true">{maximized ? "❐" : "□"}</span>
        </button>
        <button
          type="button"
          className="window-bar__control window-bar__control--close"
          aria-label="关闭"
          onClick={() => void close()}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </header>
  );
}
