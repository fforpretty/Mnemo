import { beforeEach, describe, expect, it } from "vitest";
import {
  assertLocaleKeyParity,
  BUILTIN_KNOWLEDGE_TYPE_IDS,
  detectSystemLocale,
  getLocale,
  interpolate,
  isBuiltinKnowledgeTypeId,
  knowledgeTypeDisplayName,
  LOCALE_STORAGE_KEY,
  readStoredLocale,
  resolveInitialLocale,
  setAndPersistLocale,
  setLocaleState,
  t,
  writeStoredLocale,
} from "./index";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("catalog parity", () => {
  it("keeps zh-Hans keys aligned with en-US", () => {
    expect(() => assertLocaleKeyParity()).not.toThrow();
  });

  it("includes shell navigation and header keys in both locales", () => {
    const shellKeys = [
      "nav.home",
      "nav.writing",
      "nav.knowledge",
      "nav.settings",
      "header.search",
      "header.askAi",
      "home.lede",
    ] as const;
    for (const key of shellKeys) {
      expect(t(key, "en-US").length).toBeGreaterThan(0);
      expect(t(key, "zh-Hans").length).toBeGreaterThan(0);
      expect(t(key, "en-US")).not.toBe(t(key, "zh-Hans"));
    }
  });

  it("includes writing workspace keys in both locales", () => {
    const writingKeys = [
      "writing.editor.status.saved",
      "writing.editor.status.unsaved",
      "writing.editor.status.saving",
      "writing.editor.status.failed",
      "writing.leave.saveLeave",
      "writing.leave.discardLeave",
      "writing.leave.stay",
      "writing.tree.newVolume",
      "writing.chapter.create",
      "writing.volume.create",
      "common.save",
      "common.retry",
    ] as const;
    for (const key of writingKeys) {
      expect(t(key, "en-US").length).toBeGreaterThan(0);
      expect(t(key, "zh-Hans").length).toBeGreaterThan(0);
      expect(t(key, "en-US")).not.toBe(t(key, "zh-Hans"));
    }
  });

  it("includes knowledge workspace keys in both locales", () => {
    const knowledgeKeys = [
      "knowledge.page.note",
      "knowledge.workspace.back",
      "knowledge.types.title",
      "knowledge.types.deleteConfirmWithEntries",
      "knowledge.fields.keyRequired",
      "knowledge.entries.deleteTitle",
      "knowledge.entries.deleteConfirmWithRelationships",
      "knowledge.tags.deleteConfirmUsed",
      "knowledge.relationships.deleteConfirm",
      "knowledge.builtin.character",
      "knowledge.builtin.suffix",
    ] as const;
    for (const key of knowledgeKeys) {
      expect(t(key, "en-US").length).toBeGreaterThan(0);
      expect(t(key, "zh-Hans").length).toBeGreaterThan(0);
      expect(t(key, "en-US")).not.toBe(t(key, "zh-Hans"));
    }
  });

  it("includes search and ask AI keys in both locales", () => {
    const keys = [
      "search.title",
      "search.loading",
      "search.empty",
      "search.kind.chapter",
      "search.field.summary",
      "askAi.title",
      "askAi.asking",
      "askAi.disclaimer",
      "askAi.sources.title",
      "askAi.sources.kind.knowledge",
      "errors.search.notFound",
      "errors.search.generic",
      "errors.askAi.timeout",
      "errors.askAi.nav.unknownSource",
      "common.close",
    ] as const;
    for (const key of keys) {
      expect(t(key, "en-US").length).toBeGreaterThan(0);
      expect(t(key, "zh-Hans").length).toBeGreaterThan(0);
      expect(t(key, "en-US")).not.toBe(t(key, "zh-Hans"));
    }
  });

  it("includes settings language and data keys in both locales", () => {
    const keys = [
      "settings.language.title",
      "settings.language.note",
      "settings.language.aria",
      "settings.data.backup",
      "settings.data.restore",
      "settings.data.backupSuccess",
      "settings.data.backupDialogTitle",
      "settings.ai.sectionTitle",
      "settings.ai.enableWithoutKeyMessage",
      "settings.ai.fieldsRequired",
      "settings.about.focusValue",
      "errors.backup.validation",
      "errors.restore.rolledBack",
    ] as const;
    for (const key of keys) {
      expect(t(key, "en-US").length).toBeGreaterThan(0);
      expect(t(key, "zh-Hans").length).toBeGreaterThan(0);
      expect(t(key, "en-US")).not.toBe(t(key, "zh-Hans"));
    }
  });
});

describe("builtin knowledge type display names", () => {
  it("maps built-in types by stable UUID only", () => {
    expect(
      knowledgeTypeDisplayName(
        {
          id: BUILTIN_KNOWLEDGE_TYPE_IDS.character,
          name: "Character",
          is_builtin: true,
        },
        "zh-Hans",
      ),
    ).toBe("角色");
    expect(
      knowledgeTypeDisplayName(
        {
          id: BUILTIN_KNOWLEDGE_TYPE_IDS.worldRule,
          name: "World Rule",
        },
        "en-US",
      ),
    ).toBe("World Rule");
    expect(isBuiltinKnowledgeTypeId(BUILTIN_KNOWLEDGE_TYPE_IDS.location)).toBe(
      true,
    );
  });

  it("leaves custom and unknown type names unchanged", () => {
    expect(
      knowledgeTypeDisplayName(
        { id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", name: "Faction" },
        "zh-Hans",
      ),
    ).toBe("Faction");
    expect(
      knowledgeTypeDisplayName(
        {
          id: "not-a-builtin",
          name: "角色",
          is_builtin: true,
        },
        "en-US",
      ),
    ).toBe("角色");
  });
});


describe("t / interpolate", () => {
  it("looks up English and Chinese messages", () => {
    expect(t("errors.generic", "en-US")).toBe(
      "Something went wrong. Please try again.",
    );
    expect(t("errors.generic", "zh-Hans")).toBe("操作失败，请重试。");
  });

  it("interpolates named placeholders", () => {
    expect(
      t("settings.data.restoreSuccess", "en-US", { applied: 2, known: 4 }),
    ).toBe("Restore succeeded. Applied migrations: 2; known migrations: 4.");
    expect(interpolate("Hello {name}", { name: "OPALUS" })).toBe("Hello OPALUS");
    expect(interpolate("Keep {missing}", {})).toBe("Keep {missing}");
  });
});

describe("locale persistence and detection", () => {
  it("detects zh* system tags as zh-Hans and others as en-US", () => {
    expect(detectSystemLocale(["zh-CN"])).toBe("zh-Hans");
    expect(detectSystemLocale(["zh-TW", "en-US"])).toBe("zh-Hans");
    expect(detectSystemLocale(["en-GB", "fr"])).toBe("en-US");
    expect(detectSystemLocale([])).toBe("en-US");
  });

  it("prefers stored locale over system language", () => {
    const storage = new Map<string, string>();
    const adapter = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    };

    expect(resolveInitialLocale(adapter, ["zh-CN"])).toBe("zh-Hans");
    writeStoredLocale("en-US", adapter);
    expect(readStoredLocale(adapter)).toBe("en-US");
    expect(resolveInitialLocale(adapter, ["zh-CN"])).toBe("en-US");
    expect(storage.get(LOCALE_STORAGE_KEY)).toBe("en-US");
  });

  it("setAndPersistLocale updates in-memory locale", () => {
    setAndPersistLocale("zh-Hans");
    expect(getLocale()).toBe("zh-Hans");
    setAndPersistLocale("en-US");
    expect(getLocale()).toBe("en-US");
  });
});
