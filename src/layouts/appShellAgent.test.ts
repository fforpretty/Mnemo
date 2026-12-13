import { describe, expect, it } from "vitest";
import type { AppPage } from "../navigation/types";
import {
  agentColumnClassName,
  appShellRootClass,
  isGlobalAgentPage,
} from "./appShellAgent";

describe("appShellAgent (always-visible Global Agent)", () => {
  it("mounts Agent for Home, Writing, Knowledge, and Settings", () => {
    const pages: AppPage[] = ["home", "writing", "knowledge", "settings"];
    for (const page of pages) {
      expect(isGlobalAgentPage(page)).toBe(true);
    }
  });

  it("always uses the expanded three-column shell", () => {
    expect(appShellRootClass()).toBe("app-shell app-shell--agent-expanded");
    expect(agentColumnClassName()).toBe("app-shell__agent");
  });
});
