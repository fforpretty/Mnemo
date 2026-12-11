import { describe, expect, it } from "vitest";
import { resolveFirstMarkdownAccept } from "./chapterDirtyGate";

describe("resolveFirstMarkdownAccept", () => {
  it("hydrates when Milkdown matches the loaded baseline", () => {
    expect(resolveFirstMarkdownAccept("hello", "hello")).toEqual({
      kind: "hydrate",
      markdown: "hello",
    });
  });

  it("keeps SQLite baseline when first update already diverged", () => {
    expect(resolveFirstMarkdownAccept("from-db", "from-db\nuser-edit")).toEqual({
      kind: "diverged",
      draft: "from-db\nuser-edit",
      baseline: "from-db",
    });
  });
});
