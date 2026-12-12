import { describe, expect, it } from "vitest";
import {
  resolveEditActivityEnabled,
  resolveEditorCommandsEnabled,
  resolveEditorEditable,
} from "./editorEditableGate";
import { resolveFirstMarkdownAccept } from "./chapterDirtyGate";

describe("resolveEditorEditable", () => {
  it("blocks edits before initial accept even when not disabled", () => {
    expect(
      resolveEditorEditable({ disabled: false, initialAcceptDone: false }),
    ).toBe(false);
  });

  it("allows edits after accept when not disabled", () => {
    expect(
      resolveEditorEditable({ disabled: false, initialAcceptDone: true }),
    ).toBe(true);
  });

  it("keeps archived/frozen disabled after accept", () => {
    expect(
      resolveEditorEditable({ disabled: true, initialAcceptDone: true }),
    ).toBe(false);
  });
});

describe("resolveEditorCommandsEnabled", () => {
  it("blocks toolbar before accept and while loading", () => {
    expect(
      resolveEditorCommandsEnabled({
        disabled: false,
        loading: false,
        initialAcceptDone: false,
      }),
    ).toBe(false);
    expect(
      resolveEditorCommandsEnabled({
        disabled: false,
        loading: true,
        initialAcceptDone: true,
      }),
    ).toBe(false);
  });

  it("allows toolbar after accept when ready", () => {
    expect(
      resolveEditorCommandsEnabled({
        disabled: false,
        loading: false,
        initialAcceptDone: true,
      }),
    ).toBe(true);
  });
});

describe("resolveEditActivityEnabled", () => {
  it("suppresses beforeinput/composition activity before accept", () => {
    expect(
      resolveEditActivityEnabled({
        disabled: false,
        initialAcceptDone: false,
      }),
    ).toBe(false);
  });
});

describe("init boundary sequence (Scheme A)", () => {
  it("Created-time getMarkdown hydrate stays clean; edits unlock only after accept", () => {
    // Quiet open never emits markdownUpdated; hydrate runs via getMarkdown while
    // still non-editable, so activity cannot precede accept.
    const activityEnabled = resolveEditActivityEnabled({
      disabled: false,
      initialAcceptDone: false,
    });
    expect(activityEnabled).toBe(false);

    const decision = resolveFirstMarkdownAccept(
      "A-from-db",
      "B-normalized",
      activityEnabled,
    );
    expect(decision).toEqual({
      kind: "hydrate",
      markdown: "B-normalized",
    });

    expect(
      resolveEditorEditable({ disabled: false, initialAcceptDone: true }),
    ).toBe(true);
  });

  it("after accept, activity and commands follow normal dirty path", () => {
    expect(
      resolveEditActivityEnabled({
        disabled: false,
        initialAcceptDone: true,
      }),
    ).toBe(true);
    expect(
      resolveEditorCommandsEnabled({
        disabled: false,
        loading: false,
        initialAcceptDone: true,
      }),
    ).toBe(true);
  });
});
