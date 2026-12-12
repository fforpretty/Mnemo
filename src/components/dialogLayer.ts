/**
 * LIFO stack of open dialog layers so only the topmost handles Escape / focus trap.
 */

export type DialogLayerId = symbol;

const stack: DialogLayerId[] = [];

export function pushDialogLayer(): DialogLayerId {
  const id = Symbol("dialog-layer");
  stack.push(id);
  return id;
}

export function popDialogLayer(id: DialogLayerId): void {
  const index = stack.lastIndexOf(id);
  if (index === -1) {
    return;
  }
  stack.splice(index, 1);
}

export function isTopDialogLayer(id: DialogLayerId): boolean {
  return stack.length > 0 && stack[stack.length - 1] === id;
}

export function dialogLayerDepth(): number {
  return stack.length;
}

/** Test helper — clears the stack between cases. */
export function resetDialogLayerStackForTests(): void {
  stack.length = 0;
}

export type EscapeDialogAction = "dismiss" | "swallow" | "ignore";

/**
 * Decide how the current layer should treat Escape.
 * - dismiss: invoke the layer's escape/close handler
 * - swallow: preventDefault/stop, but do not dismiss (busy / locked)
 * - ignore: not the top layer; leave the event for the top dialog
 */
export function resolveEscapeAction(options: {
  isTopLayer: boolean;
  escapeDismissible: boolean;
}): EscapeDialogAction {
  if (!options.isTopLayer) {
    return "ignore";
  }
  return options.escapeDismissible ? "dismiss" : "swallow";
}
