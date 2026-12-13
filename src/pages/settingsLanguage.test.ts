import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLocale,
  LOCALE_STORAGE_KEY,
  resolveInitialLocale,
  setAndPersistLocale,
  setLocaleState,
} from "../i18n";
import {
  applyLanguageSelection,
  LANGUAGE_OPTIONS,
  languageSelectValues,
  parseLanguageSelectValue,
} from "./settingsLanguage";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("LANGUAGE_OPTIONS", () => {
  it("exposes zh-Hans and en-US with native labels", () => {
    expect(languageSelectValues()).toEqual(["zh-Hans", "en-US"]);
    expect(LANGUAGE_OPTIONS.map((o) => o.value)).toEqual([
      "zh-Hans",
      "en-US",
    ]);
    expect(LANGUAGE_OPTIONS.find((o) => o.value === "zh-Hans")?.label).toBe(
      "简体中文",
    );
    expect(LANGUAGE_OPTIONS.find((o) => o.value === "en-US")?.label).toBe(
      "English",
    );
  });

  it("parses select values and rejects unknown tags", () => {
    expect(parseLanguageSelectValue("zh-Hans")).toBe("zh-Hans");
    expect(parseLanguageSelectValue("en-US")).toBe("en-US");
    expect(parseLanguageSelectValue("en")).toBeNull();
    expect(parseLanguageSelectValue("fr")).toBeNull();
  });
});

describe("applyLanguageSelection", () => {
  it("calls setLocale only when the value changes to a known locale", () => {
    const setLocale = vi.fn();
    expect(applyLanguageSelection("en-US", "en-US", setLocale)).toBe(false);
    expect(setLocale).not.toHaveBeenCalled();

    expect(applyLanguageSelection("en-US", "zh-Hans", setLocale)).toBe(true);
    expect(setLocale).toHaveBeenCalledWith("zh-Hans");

    setLocale.mockClear();
    expect(applyLanguageSelection("en-US", "nope", setLocale)).toBe(false);
    expect(setLocale).not.toHaveBeenCalled();
  });
});

describe("locale persistence for Settings language", () => {
  it("persists via opalus.locale and prefers stored over system", () => {
    const storage = new Map<string, string>();
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    };

    setAndPersistLocale("zh-Hans");
    expect(getLocale()).toBe("zh-Hans");

    // Mimic write that Settings setLocale performs through the real store.
    adapter.setItem(LOCALE_STORAGE_KEY, "zh-Hans");
    expect(resolveInitialLocale(adapter, ["en-US"])).toBe("zh-Hans");
    expect(resolveInitialLocale(adapter, ["zh-CN"])).toBe("zh-Hans");

    storage.clear();
    expect(resolveInitialLocale(adapter, ["zh-CN"])).toBe("zh-Hans");
    expect(resolveInitialLocale(adapter, ["en-GB"])).toBe("en-US");
  });
});
