/**
 * Phase 6.3-B1-D: editing is allowed only after the first Markdown accept
 * (hydration export) and while the editor is not locked (archived / frozen).
 */
export function resolveEditorEditable(options: {
  disabled: boolean;
  initialAcceptDone: boolean;
}): boolean {
  return !options.disabled && options.initialAcceptDone;
}

/** Toolbar / command gate — also waits for Milkdown instance readiness. */
export function resolveEditorCommandsEnabled(options: {
  disabled: boolean;
  loading: boolean;
  initialAcceptDone: boolean;
}): boolean {
  return (
    !options.disabled && !options.loading && options.initialAcceptDone
  );
}

/**
 * beforeinput / composition activity must not run until the first accept,
 * so IME start cannot poison Scheme A hydration.
 */
export function resolveEditActivityEnabled(options: {
  disabled: boolean;
  initialAcceptDone: boolean;
}): boolean {
  return resolveEditorEditable(options);
}
