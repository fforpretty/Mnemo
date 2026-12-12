import { afterEach, describe, expect, it } from "vitest";
import {
  dialogLayerDepth,
  isTopDialogLayer,
  popDialogLayer,
  pushDialogLayer,
  resetDialogLayerStackForTests,
  resolveEscapeAction,
} from "./dialogLayer";

afterEach(() => {
  resetDialogLayerStackForTests();
});

describe("dialogLayer stack", () => {
  it("treats the last pushed layer as top", () => {
    const first = pushDialogLayer();
    const second = pushDialogLayer();
    expect(dialogLayerDepth()).toBe(2);
    expect(isTopDialogLayer(first)).toBe(false);
    expect(isTopDialogLayer(second)).toBe(true);
    popDialogLayer(second);
    expect(isTopDialogLayer(first)).toBe(true);
    expect(dialogLayerDepth()).toBe(1);
  });

  it("pop of a missing id is a no-op", () => {
    const id = pushDialogLayer();
    popDialogLayer(Symbol("other"));
    expect(isTopDialogLayer(id)).toBe(true);
  });
});

describe("resolveEscapeAction", () => {
  it("ignores Escape when the layer is not on top", () => {
    expect(
      resolveEscapeAction({ isTopLayer: false, escapeDismissible: true }),
    ).toBe("ignore");
  });

  it("dismisses when top and dismissible", () => {
    expect(
      resolveEscapeAction({ isTopLayer: true, escapeDismissible: true }),
    ).toBe("dismiss");
  });

  it("swallows Escape when top but not dismissible (busy)", () => {
    expect(
      resolveEscapeAction({ isTopLayer: true, escapeDismissible: false }),
    ).toBe("swallow");
  });
});
