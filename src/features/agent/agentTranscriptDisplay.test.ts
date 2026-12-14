import { describe, expect, it } from "vitest";
import { displayUserJournalText } from "./agentTranscriptDisplay";

describe("displayUserJournalText", () => {
  it("strips staged import trailer", () => {
    expect(
      displayUserJournalText(
        'Hello\n\n[Staged import "x" with staged_import_id=abc (~12 chars).]',
      ),
    ).toBe("Hello");
  });

  it("keeps ordinary text", () => {
    expect(displayUserJournalText("just a question")).toBe("just a question");
  });
});
