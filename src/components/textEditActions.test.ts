import { describe, expect, it } from "vitest";
import {
  buildTextEditMenuItems,
  resolveTextEditTarget,
  type TextEditCapability,
} from "./textEditActions";

const labels = {
  cut: "Cut",
  copy: "Copy",
  paste: "Paste",
  selectAll: "Select all",
};

describe("buildTextEditMenuItems", () => {
  it("disables cut/copy without selection and paste when read-only", () => {
    const cap: TextEditCapability = {
      kind: "textarea",
      writable: true,
      hasSelection: false,
      element: null,
    };
    const items = buildTextEditMenuItems(cap, labels, { forceReadOnly: true });
    expect(items.find((i) => i.id === "cut")?.disabled).toBe(true);
    expect(items.find((i) => i.id === "copy")?.disabled).toBe(true);
    expect(items.find((i) => i.id === "paste")?.disabled).toBe(true);
    expect(items.find((i) => i.id === "selectAll")?.disabled).toBe(false);
  });

  it("enables cut when writable with selection", () => {
    const cap: TextEditCapability = {
      kind: "textarea",
      writable: true,
      hasSelection: true,
      element: null,
    };
    const items = buildTextEditMenuItems(cap, labels);
    expect(items.find((i) => i.id === "cut")?.disabled).toBe(false);
    expect(items.find((i) => i.id === "copy")?.disabled).toBe(false);
    expect(items.find((i) => i.id === "paste")?.disabled).toBe(false);
  });

  it("returns empty when target is not editable text", () => {
    expect(
      buildTextEditMenuItems(
        { kind: null, writable: false, hasSelection: false, element: null },
        labels,
      ),
    ).toEqual([]);
  });
});

describe("resolveTextEditTarget", () => {
  it("returns null for non-elements", () => {
    expect(resolveTextEditTarget(null).kind).toBeNull();
  });
});
