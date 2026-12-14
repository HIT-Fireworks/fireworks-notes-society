import type { CourseCatalogCourse } from "./course-catalog";
import type { ResourceTreeSnapshot } from "./resource-tree";

// A navigation anchor for public evidence, never an alias or a file binding.
// Group paths once per course and revision rather than once per repository member.
export type MaterialTitleGroup = [code: string, repoId: string, commit: string, paths: string[]];

export function materialTitleIndex(
  courses: readonly CourseCatalogCourse[], snapshots: ReadonlyMap<string, ResourceTreeSnapshot>,
): MaterialTitleGroup[] {
  const members = new Map<string, Set<string>>();
  for (const { code, repoId, hasMaterial, resourceStatus } of courses) {
    if (!repoId || !hasMaterial || resourceStatus === "pending_resources") continue;
    let codes = members.get(repoId);
    if (!codes) members.set(repoId, codes = new Set());
    codes.add(code);
  }
  const groups: MaterialTitleGroup[] = [];
  for (const [repoId, codes] of members) {
    const tree = snapshots.get(repoId);
    if (!tree || tree.repoId !== repoId) continue;
    const entryCode = codes.size === 1 ? codes.values().next().value : codes.has(repoId) ? repoId : undefined;
    const titles = new Map<string, Set<string>>();
    for (const entry of tree.entries) {
      if (entry.type !== "blob") continue;
      const explicit = new Set(entry.path.replace(/\.[^/.]+$/, "").split("/").filter(part => codes.has(part)));
      if (explicit.size > 1) continue;
      const code = explicit.values().next().value ?? entryCode;
      if (!code) continue;
      let paths = titles.get(code);
      if (!paths) titles.set(code, paths = new Set());
      paths.add(entry.path);
    }
    for (const [code, paths] of titles) groups.push([code, repoId, tree.commit, [...paths]]);
  }
  return groups;
}
