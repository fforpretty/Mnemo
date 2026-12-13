import type { Project } from "../../types/project";

/**
 * Client-side Agent picker filter: case-insensitive substring on project.name.
 * Blank query returns all projects (including archived).
 */
export function filterProjectsByName(
  projects: readonly Project[],
  rawQuery: string,
): Project[] {
  const query = rawQuery.trim().toLowerCase();
  if (query.length === 0) {
    return [...projects];
  }
  return projects.filter((project) =>
    project.name.toLowerCase().includes(query),
  );
}
