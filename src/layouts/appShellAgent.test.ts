import { describe, expect, it } from "vitest";
import type { AppPage } from "../navigation/types";
import {
  agentColumnClassName,
  appShellRootClass,
  isGlobalAgentPage,
} from "./appShellAgent";

describe("appShellAgent (collapsible Global Agent + sidebar)", () => {
  it("mounts Agent for Home, Writing, Knowledge, and Settings", () => {
    const pages: AppPage[] = ["home", "writing", "knowledge", "settings"];
    for (const page of pages) {
      expect(isGlobalAgentPage(page)).toBe(true);
    }
  });

  it("builds shell classes from expand flags", () => {
    expect(
      appShellRootClass({ agentExpanded: true, sidebarExpanded: true }),
    ).toBe("app-shell app-shell--agent-expanded");
    expect(
      appShellRootClass({ agentExpanded: false, sidebarExpanded: true }),
    ).toBe("app-shell app-shell--agent-collapsed");
    expect(
      appShellRootClass({ agentExpanded: true, sidebarExpanded: false }),
    ).toBe("app-shell app-shell--agent-expanded app-shell--sidebar-collapsed");
    expect(
      appShellRootClass({ agentExpanded: false, sidebarExpanded: false }),
    ).toBe("app-shell app-shell--agent-collapsed app-shell--sidebar-collapsed");
  });

  it("marks collapsed agent column", () => {
    expect(agentColumnClassName(true)).toBe("app-shell__agent");
    expect(agentColumnClassName(false)).toBe(
      "app-shell__agent app-shell__agent--collapsed",
    );
  });
});
