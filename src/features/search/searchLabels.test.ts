import { beforeEach, describe, expect, it } from "vitest";
import { setLocaleState } from "../../i18n";
import {
  formatSearchMatchedFields,
  searchKindLabel,
  searchMatchedFieldLabel,
} from "./searchLabels";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("searchLabels", () => {
  it("maps kind and matched field labels in both locales", () => {
    expect(searchKindLabel("chapter", "en-US")).toBe("Chapter");
    expect(searchKindLabel("knowledge_entry", "zh-Hans")).toBe("知识");
    expect(searchMatchedFieldLabel("title", "zh-Hans")).toBe("标题");
    expect(searchMatchedFieldLabel("summary", "en-US")).toBe("Summary");
    expect(formatSearchMatchedFields(["name", "content"], "zh-Hans")).toBe(
      "名称, 正文",
    );
  });

  it("leaves unknown field tokens unchanged", () => {
    expect(searchMatchedFieldLabel("mystery", "en-US")).toBe("mystery");
  });
});
