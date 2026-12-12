import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../../services/errors";
import { setLocaleState } from "../../i18n";
import { formatSearchError } from "./searchError";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("formatSearchError", () => {
  it("maps known codes without echoing raw messages", () => {
    expect(
      formatSearchError(new AppError("NOT_FOUND", "project not found: leak")),
    ).toBe("That project could not be found. It may have been removed.");
    expect(
      formatSearchError(
        new AppError("VALIDATION", "type_id does not belong to project"),
      ),
    ).toBe(
      "The search request could not be validated. Check filters and try again.",
    );
    expect(
      formatSearchError(
        new AppError("DATABASE_UNAVAILABLE", "db locked: secret path"),
      ),
    ).toMatch(/temporarily unavailable/i);
    expect(
      formatSearchError(new AppError("DATABASE", "sqlite oops")),
    ).toMatch(/database error/i);
    expect(formatSearchError(new AppError("IO", "disk failed"))).toMatch(
      /file system/i,
    );
  });

  it("uses safe generic fallback for unknown codes and non-AppError", () => {
    expect(
      formatSearchError(new AppError("INTERNAL", "Authorization: Bearer sk-x")),
    ).toBe("Something went wrong while searching. Please try again.");
    const message = formatSearchError(
      new Error("Authorization: Bearer sk-leaked"),
    );
    expect(message).toBe(
      "Something went wrong while searching. Please try again.",
    );
    expect(message).not.toMatch(/sk-/i);
    expect(message).not.toMatch(/bearer/i);
  });

  it("returns zh-Hans copy when locale is zh-Hans", () => {
    expect(
      formatSearchError(new AppError("NOT_FOUND", "x"), "zh-Hans"),
    ).toBe("找不到该项目，可能已被删除。");
  });
});
