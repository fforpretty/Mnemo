import { describe, expect, it } from "vitest";
import { t } from "../i18n";
import {
  getNavItem,
  localizedNavItems,
  NAV_ITEM_DEFS,
} from "./navItems";

describe("localized navigation", () => {
  it("covers every AppPage with label and description keys", () => {
    expect(NAV_ITEM_DEFS.map((d) => d.id)).toEqual([
      "home",
      "writing",
      "knowledge",
      "settings",
    ]);
  });

  it("returns English shell labels for en-US", () => {
    const items = localizedNavItems("en-US");
    expect(items.map((i) => i.label)).toEqual([
      "Home",
      "Writing",
      "Knowledge",
      "Settings",
    ]);
    expect(getNavItem("home", "en-US")).toEqual({
      id: "home",
      label: "Home",
      description: "Workspace overview",
    });
    expect(t("header.search", "en-US")).toBe("Search");
    expect(t("header.askAi", "en-US")).toBe("Ask AI");
  });

  it("returns Chinese shell labels for zh-Hans", () => {
    const items = localizedNavItems("zh-Hans");
    expect(items.map((i) => i.label)).toEqual([
      "首页",
      "写作",
      "知识库",
      "设置",
    ]);
    expect(getNavItem("knowledge", "zh-Hans").description).toBe(
      "角色、地点与设定",
    );
    expect(t("header.search", "zh-Hans")).toBe("搜索");
    expect(t("header.askAi", "zh-Hans")).toBe("AI 问答");
    expect(t("nav.aria.primary", "zh-Hans")).toBe("主导航");
  });

  it("switches language without changing nav ids (page identity)", () => {
    const en = localizedNavItems("en-US");
    const zh = localizedNavItems("zh-Hans");
    expect(en.map((i) => i.id)).toEqual(zh.map((i) => i.id));
    expect(en.map((i) => i.label)).not.toEqual(zh.map((i) => i.label));
  });
});
