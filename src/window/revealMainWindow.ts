/**
 * Reveal the main Tauri window after first paint.
 *
 * Starting with `visible: false` + maximizing before `show()` avoids the
 * Windows WebView2 white flash introduced by undecorated + maximized startup.
 */
let revealed = false;

export async function revealMainWindow(): Promise<void> {
  if (revealed) {
    return;
  }
  revealed = true;

  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    await win.maximize();
    // Brief yield so the maximized surface can paint before becoming visible.
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 50);
    });
    await win.show();
    await win.setFocus();
  } catch {
    // Outside Tauri, or missing ACL — leave the browser/dev page as-is.
  }
}

/** Schedule reveal after the next two animation frames (post-React paint). */
export function scheduleRevealMainWindow(): void {
  const run = () => {
    void revealMainWindow();
  };

  if (typeof requestAnimationFrame !== "function") {
    window.setTimeout(run, 0);
    return;
  }

  requestAnimationFrame(() => {
    requestAnimationFrame(run);
  });

  // Safety net if paint scheduling stalls.
  window.setTimeout(run, 2000);
}
