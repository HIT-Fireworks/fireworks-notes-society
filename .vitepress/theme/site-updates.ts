import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getCourseCatalogDirectory } from "./course-catalog-delivery";
import { detailHref, siteOrigin } from "./course-location";
import { getResourceTreeSnapshots } from "./resource-tree-store";
import { statsFromSnapshot } from "./resource-tree";

export type SiteUpdateKind = "plan" | "material" | "site";

export interface SiteUpdateItem {
  id: string;
  kind: SiteUpdateKind;
  badge: string;
  title: string;
  summary: string;
  date: string;
  href: string;
  externalUrl?: string;
  repoId?: string;
  fileCount?: number;
  courseCount?: number;
}

export interface SiteUpdatesData {
  generatedAt: string;
  registry: {
    repository: string;
    commit: string;
    generation: number;
  };
  stats: {
    courseCount: number;
    materialCourseCount: number;
    planCount: number;
    repositoryCount: number;
    activeRepositoryCount: number;
    fileCount: number;
  };
  items: SiteUpdateItem[];
}

interface BuildMetaFile {
  generatedAt?: string;
  registry?: { repository?: string; commit?: string; generation?: number };
  repositories?: Record<string, { commit?: string; treeSha?: string }>;
}

const candidateRoot = path.resolve(import.meta.dirname, "../..");
const root = existsSync(path.join(candidateRoot, "data/registry-source.v1.json")) ? candidateRoot : process.cwd();

function readJsonSafe<T>(filePath: string): T | undefined {
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch {
    return undefined;
  }
}

function readGitMilestones(limit = 8): Array<{ hash: string; date: string; subject: string }> {
  try {
    const raw = execFileSync("git", ["log", `-n${limit * 2}`, "--format=%H%x1f%cI%x1f%s"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 4000,
    });
    const rows: Array<{ hash: string; date: string; subject: string }> = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const [hash, date, subject] = line.split("\x1f");
      if (!hash || !date || !subject) continue;
      if (/^(chore\(deploy\)|fix\(deploy\))/.test(subject)) continue;
      rows.push({ hash, date, subject });
      if (rows.length >= limit) break;
    }
    return rows;
  } catch {
    return [];
  }
}

function readableBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function buildSiteUpdates(): SiteUpdatesData {
  const directory = getCourseCatalogDirectory();
  const snapshots = getResourceTreeSnapshots();
  const buildMeta = readJsonSafe<BuildMetaFile>(path.join(root, "data/resource-tree-cache/resource-build-meta.json"));
  const registrySource = readJsonSafe<{ repository?: string; commit?: string; generation?: number }>(
    path.join(root, "data/registry-source.v1.json"),
  );

  const generatedAt = buildMeta?.generatedAt || "2026-12-14T08:38:43.285Z";
  const registry = {
    repository: registrySource?.repository || buildMeta?.registry?.repository || "HIT-Fireworks/fireworks-course-registry-v2",
    commit: registrySource?.commit || buildMeta?.registry?.commit || "",
    generation: registrySource?.generation ?? buildMeta?.registry?.generation ?? 0,
  };

  const coursesByRepo = new Map<string, Array<{ code: string; name: string }>>();
  for (const course of directory.courses) {
    if (!course.repoId) continue;
    const list = coursesByRepo.get(course.repoId) ?? [];
    list.push({ code: course.code, name: course.name });
    coursesByRepo.set(course.repoId, list);
  }

  let activeRepositoryCount = 0;
  let totalFiles = 0;
  const repoSummaries: Array<{
    repoId: string;
    commit: string;
    fileCount: number;
    bytes: number;
    categories: Array<{ name: string; count: number }>;
    courses: Array<{ code: string; name: string }>;
  }> = [];

  for (const [repoId, snapshot] of snapshots) {
    const stats = statsFromSnapshot(snapshot);
    if (stats.fileCount > 0) {
      activeRepositoryCount++;
      totalFiles += stats.fileCount;
      repoSummaries.push({
        repoId,
        commit: snapshot.commit,
        fileCount: stats.fileCount,
        bytes: stats.bytes,
        categories: stats.categories,
        courses: coursesByRepo.get(repoId) ?? [],
      });
    }
  }

  repoSummaries.sort((a, b) => b.fileCount - a.fileCount || b.bytes - a.bytes || a.repoId.localeCompare(b.repoId));

  const materialCourseCount = directory.courses.filter((c) => c.hasMaterial).length;
  const items: SiteUpdateItem[] = [];

  // 1. Registry & execution plan revision milestone
  const cohortRange = directory.entryCohorts.length
    ? `${directory.entryCohorts.at(-1)}–${directory.entryCohorts[0]} 级`
    : "全年级";
  items.push({
    id: `registry-gen-${registry.generation}-${registry.commit.slice(0, 8)}`,
    kind: "plan",
    badge: "计划修订",
    title: `第 ${registry.generation} 代课程目录与教学计划同步完成`,
    summary: `收录 ${directory.courses.length.toLocaleString("zh-CN")} 门课程、${directory.plans.length.toLocaleString("zh-CN")} 份教学计划（覆盖 ${cohortRange} 执行计划与培养方案），已有资料覆盖 ${materialCourseCount.toLocaleString("zh-CN")} 个课号。`,
    date: generatedAt,
    href: "/courses/",
    externalUrl: registry.commit ? `https://github.com/${registry.repository}/commit/${registry.commit}` : undefined,
  });

  // 2. Real git site & sync milestones
  const commits = readGitMilestones(6);
  for (const commit of commits) {
    const isSync = /同步 Registry|资料树|分类投影|英才和强基/.test(commit.subject);
    const cleanTitle = commit.subject.replace(/^[a-z]+(?:\([^)]+\))?:\s*/i, "");
    items.push({
      id: `commit-${commit.hash.slice(0, 10)}`,
      kind: isSync ? "plan" : "site",
      badge: isSync ? "计划修订" : "站点更新",
      title: cleanTitle,
      summary: `提交 ${commit.hash.slice(0, 7)} 已合入主分支并同步发布至正式站。`,
      date: commit.date,
      href: isSync ? "/courses/" : "/",
      externalUrl: `https://github.com/HIT-Fireworks/fireworks-notes-society/commit/${commit.hash}`,
    });
  }

  // 3. Deduplicated per-repository material updates (one item per repo)
  for (const repo of repoSummaries.slice(0, 24)) {
    const catText = repo.categories
      .slice(0, 4)
      .map((c) => `${c.name} ${c.count}`)
      .join("、");
    const primaryCourse = repo.courses[0];
    const distinctNames = Array.from(new Set(repo.courses.map((c) => c.name))).slice(0, 3);
    const title = distinctNames.length
      ? `${distinctNames.join(" / ")}${repo.courses.length > distinctNames.length ? " 等" : ""}（${repo.repoId}）`
      : `专题资料仓 ${repo.repoId}`;
    items.push({
      id: `repo-${repo.repoId}-${repo.commit.slice(0, 8)}`,
      kind: "material",
      badge: "资料更新",
      title,
      summary: `共 ${repo.fileCount} 份资料（${catText || "已归档"}，${readableBytes(repo.bytes)}）${repo.courses.length ? `，关联 ${repo.courses.length} 个课号` : ""}。`,
      date: generatedAt,
      href: primaryCourse ? detailHref(primaryCourse.code) : "/lessons/",
      externalUrl: `https://github.com/HIT-Fireworks/${encodeURIComponent(repo.repoId)}/commit/${repo.commit}`,
      repoId: repo.repoId,
      fileCount: repo.fileCount,
      courseCount: repo.courses.length,
    });
  }

  return {
    generatedAt,
    registry,
    stats: {
      courseCount: directory.courses.length,
      materialCourseCount,
      planCount: directory.plans.length,
      repositoryCount: snapshots.size,
      activeRepositoryCount,
      fileCount: totalFiles,
    },
    items,
  };
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function renderUpdatesRss(data: SiteUpdatesData): string {
  const feedUrl = `${siteOrigin}/feed.xml`;
  const updatesUrl = `${siteOrigin}/updates/`;
  const buildDate = new Date(data.generatedAt).toUTCString();
  const itemXml = data.items
    .slice(0, 40)
    .map((item) => {
      const link = new URL(item.href, siteOrigin).href;
      const pubDate = new Date(item.date).toUTCString();
      return [
        "    <item>",
        `      <title>${xmlEscape(`[${item.badge}] ${item.title}`)}</title>`,
        `      <link>${xmlEscape(link)}</link>`,
        `      <guid isPermaLink="false">${xmlEscape(`${siteOrigin}/updates/#${item.id}`)}</guid>`,
        `      <pubDate>${xmlEscape(pubDate)}</pubDate>`,
        `      <category>${xmlEscape(item.badge)}</category>`,
        `      <description>${xmlEscape(item.summary)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>薪火笔记社 · 课程资料与教学计划更新</title>",
    `    <link>${xmlEscape(updatesUrl)}</link>`,
    "    <description>哈尔滨工业大学薪火笔记社的课程资料仓库更新、教学计划修订与站点变更订阅。</description>",
    "    <language>zh-CN</language>",
    `    <lastBuildDate>${xmlEscape(buildDate)}</lastBuildDate>`,
    `    <atom:link href="${xmlEscape(feedUrl)}" rel="self" type="application/rss+xml" />`,
    itemXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
