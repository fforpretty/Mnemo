import { describe, expect, it } from "vitest";
import { pickInitialFocusElement, resolveTabWrapTarget } from "./dialogFocus";

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = {
    tagName: tag.toUpperCase(),
    focus() {
      return undefined;
    },
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
    hasAttribute(name: string) {
      return name in attrs;
    },
  } as unknown as HTMLElement;
  return node;
}

describe("resolveTabWrapTarget", () => {
  const a = el("button");
  const b = el("button");
  const c = el("button");
  const focusables = [a, b, c];

  it("wraps forward from the last element to the first", () => {
    expect(resolveTabWrapTarget(focusables, c, false)).toBe(a);
  });

  it("wraps backward from the first element to the last", () => {
    expect(resolveTabWrapTarget(focusables, a, true)).toBe(c);
  });

  it("does not intercept Tab in the middle of the list", () => {
    expect(resolveTabWrapTarget(focusables, b, false)).toBeNull();
    expect(resolveTabWrapTarget(focusables, b, true)).toBeNull();
  });

  it("keeps a single focusable locked under Tab", () => {
    expect(resolveTabWrapTarget([a], a, false)).toBe(a);
    expect(resolveTabWrapTarget([a], a, true)).toBe(a);
  });

  it("returns null when there are no focusables", () => {
    expect(resolveTabWrapTarget([], null, false)).toBeNull();
  });
});

describe("pickInitialFocusElement", () => {
  it("prefers data-dialog-initial-focus over autofocus", () => {
    const preferred = el("textarea");
    const autofocused = el("input");
    const root = {
      querySelector(selector: string) {
        if (selector === "[data-dialog-initial-focus]") {
          return preferred;
        }
        if (selector === "[autofocus]") {
          return autofocused;
        }
        return null;
      },
      querySelectorAll() {
        return [] as unknown as NodeListOf<Element>;
      },
    } as unknown as ParentNode;

    expect(pickInitialFocusElement(root)).toBe(preferred);
  });
});
