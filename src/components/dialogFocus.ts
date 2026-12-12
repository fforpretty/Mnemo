const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function asFocusableElement(node: Element | null | undefined): HTMLElement | null {
  if (!node) {
    return null;
  }
  const candidate = node as HTMLElement;
  if (typeof candidate.focus !== "function") {
    return null;
  }
  return candidate;
}

export function getFocusableElements(root: ParentNode): HTMLElement[] {
  const nodes = root.querySelectorAll(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];
  for (const node of nodes) {
    const element = asFocusableElement(node);
    if (!element) {
      continue;
    }
    if (element.closest?.("[aria-hidden='true']")) {
      continue;
    }
    result.push(element);
  }
  return result;
}

export function pickInitialFocusElement(root: ParentNode): HTMLElement | null {
  const preferred = asFocusableElement(
    root.querySelector("[data-dialog-initial-focus]"),
  );
  if (preferred) {
    return preferred;
  }
  const autofocus = asFocusableElement(root.querySelector("[autofocus]"));
  if (autofocus) {
    return autofocus;
  }
  const focusables = getFocusableElements(root);
  return focusables[0] ?? null;
}

/**
 * Returns the element that should receive focus after Tab / Shift+Tab,
 * or null when the event should not be intercepted.
 */
export function resolveTabWrapTarget(
  focusables: HTMLElement[],
  active: Element | null,
  shiftKey: boolean,
): HTMLElement | null {
  if (focusables.length === 0) {
    return null;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (focusables.length === 1) {
    return first;
  }
  if (shiftKey) {
    if (active === first || active === null || !focusables.includes(active as HTMLElement)) {
      return last;
    }
    return null;
  }
  if (active === last || active === null || !focusables.includes(active as HTMLElement)) {
    return first;
  }
  return null;
}

export function restoreFocus(target: Element | null): void {
  if (!(target instanceof HTMLElement)) {
    return;
  }
  if (!target.isConnected) {
    return;
  }
  target.focus();
}
