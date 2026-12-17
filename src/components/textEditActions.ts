export type TextEditTargetKind = "input" | "textarea" | "contenteditable" | null;

export type TextEditCapability = {
  kind: TextEditTargetKind;
  writable: boolean;
  hasSelection: boolean;
  element: HTMLElement | null;
};

function isTextInput(
  el: Element,
): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

function isContentEditable(el: Element): el is HTMLElement {
  return el instanceof HTMLElement && el.isContentEditable;
}

/** Resolve the nearest editable text surface from an event target. */
export function resolveTextEditTarget(
  target: EventTarget | null,
): TextEditCapability {
  if (
    target == null ||
    typeof Element === "undefined" ||
    !(target instanceof Element)
  ) {
    return { kind: null, writable: false, hasSelection: false, element: null };
  }

  const input = target.closest("input, textarea");
  if (input && isTextInput(input)) {
    if (input instanceof HTMLInputElement) {
      const allowed = new Set([
        "",
        "text",
        "search",
        "url",
        "tel",
        "password",
        "email",
        "number",
      ]);
      if (!allowed.has(input.type)) {
        return {
          kind: null,
          writable: false,
          hasSelection: false,
          element: null,
        };
      }
    }
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    return {
      kind: input instanceof HTMLTextAreaElement ? "textarea" : "input",
      writable: !input.disabled && !input.readOnly,
      hasSelection: end > start,
      element: input,
    };
  }

  const editable = target.closest("[contenteditable]");
  if (editable && isContentEditable(editable)) {
    const selection = window.getSelection();
    const hasSelection =
      Boolean(selection) &&
      !selection!.isCollapsed &&
      selection!.rangeCount > 0 &&
      (editable.contains(selection!.anchorNode) ||
        editable.contains(selection!.focusNode));
    return {
      kind: "contenteditable",
      writable: true,
      hasSelection,
      element: editable,
    };
  }

  return { kind: null, writable: false, hasSelection: false, element: null };
}

export function runTextCut(cap: TextEditCapability): boolean {
  if (!cap.element || !cap.writable || !cap.hasSelection) {
    return false;
  }
  cap.element.focus();
  return document.execCommand("cut");
}

export function runTextCopy(cap: TextEditCapability): boolean {
  if (!cap.element || !cap.hasSelection) {
    return false;
  }
  cap.element.focus();
  return document.execCommand("copy");
}

export function runTextSelectAll(cap: TextEditCapability): boolean {
  if (!cap.element) {
    return false;
  }
  cap.element.focus();
  if (isTextInput(cap.element)) {
    cap.element.select();
    return true;
  }
  return document.execCommand("selectAll");
}

function insertPlainText(cap: TextEditCapability, text: string): boolean {
  if (!cap.element || !cap.writable) {
    return false;
  }
  cap.element.focus();
  if (isTextInput(cap.element)) {
    const el = cap.element;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    const proto = Object.getOwnPropertyDescriptor(
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype,
      "value",
    );
    proto?.set?.call(el, next);
    const caret = start + text.length;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  return document.execCommand("insertText", false, text);
}

/**
 * Paste plain text into the resolved target.
 * Uses clipboard.readText when available; falls back to execCommand("paste").
 */
export async function runTextPaste(cap: TextEditCapability): Promise<boolean> {
  if (!cap.element || !cap.writable) {
    return false;
  }
  cap.element.focus();
  try {
    if (navigator.clipboard?.readText) {
      const text = await navigator.clipboard.readText();
      if (text.length > 0) {
        return insertPlainText(cap, text);
      }
    }
  } catch {
    // Fall through to execCommand.
  }
  return document.execCommand("paste");
}

export type TextEditLabels = {
  cut: string;
  copy: string;
  paste: string;
  selectAll: string;
};

export type TextEditMenuActionId = "cut" | "copy" | "paste" | "selectAll";

export type BuiltTextEditMenuItem = {
  id: TextEditMenuActionId;
  label: string;
  disabled: boolean;
  separatorBefore?: boolean;
};

/** Build menu descriptors (no handlers) for a text-edit surface. */
export function buildTextEditMenuItems(
  cap: TextEditCapability,
  labels: TextEditLabels,
  options?: { forceReadOnly?: boolean },
): BuiltTextEditMenuItem[] {
  if (!cap.kind) {
    return [];
  }
  const writable = cap.writable && !options?.forceReadOnly;
  return [
    {
      id: "cut",
      label: labels.cut,
      disabled: !writable || !cap.hasSelection,
    },
    {
      id: "copy",
      label: labels.copy,
      disabled: !cap.hasSelection,
    },
    {
      id: "paste",
      label: labels.paste,
      disabled: !writable,
    },
    {
      id: "selectAll",
      label: labels.selectAll,
      disabled: false,
      separatorBefore: true,
    },
  ];
}

export async function runTextEditAction(
  id: TextEditMenuActionId,
  cap: TextEditCapability,
): Promise<boolean> {
  switch (id) {
    case "cut":
      return runTextCut(cap);
    case "copy":
      return runTextCopy(cap);
    case "paste":
      return runTextPaste(cap);
    case "selectAll":
      return runTextSelectAll(cap);
  }
}
