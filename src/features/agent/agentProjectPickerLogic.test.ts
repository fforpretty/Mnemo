import { describe, expect, it } from "vitest";
import type { Project } from "../../types/project";
import { filterProjectsByName } from "./agentProjectPickerLogic";

function project(
  id: string,
  name: string,
  status: Project["status"] = "active",
): Project {
  return {
    id,
    name,
    description: "",
    status,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

const sample: Project[] = [
  project("1", "Dragon Quest"),
  project("2", "archived notes", "archived"),
  project("3", "On Hold Tale", "on_hold"),
  project("4", "COMPLETED saga", "completed"),
];

describe("filterProjectsByName (C3 Agent picker)", () => {
  it("blank query returns all projects including archived", () => {
    expect(filterProjectsByName(sample, "")).toHaveLength(4);
    expect(filterProjectsByName(sample, "   ").map((p) => p.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(
      filterProjectsByName(sample, "").some((p) => p.status === "archived"),
    ).toBe(true);
  });

  it("filters by name case-insensitively", () => {
    expect(filterProjectsByName(sample, "dragon").map((p) => p.id)).toEqual([
      "1",
    ]);
    expect(filterProjectsByName(sample, "ARCHIVED").map((p) => p.id)).toEqual([
      "2",
    ]);
    expect(filterProjectsByName(sample, "hold").map((p) => p.id)).toEqual([
      "3",
    ]);
  });

  it("returns empty list when nothing matches", () => {
    expect(filterProjectsByName(sample, "zzzz-nope")).toEqual([]);
  });

  it("archived projects participate in search", () => {
    expect(filterProjectsByName(sample, "notes")[0]?.status).toBe("archived");
  });
});
