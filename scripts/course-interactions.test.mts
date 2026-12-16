import assert from "node:assert/strict";
import { test } from "node:test";
import { unzipSync, zipSync } from "fflate";
import { archivePlan, fileLocation, listZipEntries, MiB, packageFiles, previewKind, readFileBytes } from "../.vitepress/theme/file-actions.ts";
import { arrangementCorrectionHref, copyrightFeedbackHref, courseFromPath, detailHref, feedbackHref, siteCorrectionHref, siteOrigin, webUploadHref } from "../.vitepress/theme/course-location.ts";
import { decoratePage, pageMetadata } from "../.vitepress/theme/site-pages.ts";
import { renderUpdatesRss, type SiteUpdatesData } from "../.vitepress/theme/site-updates.ts";
import { type FilterRows } from "../.vitepress/theme/course-filters.ts";
import { searchCourses } from "../.vitepress/theme/course-search.ts";
import type { SearchOptions } from "../.vitepress/theme/search/search-engine.ts";
import type { CourseCatalogCourse } from "../.vitepress/theme/course-catalog.ts";
import type { ResourceFile } from "../.vitepress/theme/resource-tree.ts";
import { materialTitleIndex } from "../.vitepress/theme/material-title-index.ts";
import { normalizeGitTree } from "../.vitepress/theme/resource-tree.ts";

const sample = (code: string): CourseCatalogCourse => ({
  code, name: '课程甲 & "专题"', aliases: [], offeringColleges: ["甲院", "乙院"], schools: ["丙院", "丁院"],
  terms: ["第一学年秋季", "第三学年春季"], hasMaterial: false, fileCount: 0, bytes: 0,
});

test("公开标题只索引一次，明确目录优先，共仓非成员、待资源和不明归属不扩散", () => {
  const withFiles = (code: string, repoId: string) => ({ ...sample(code), repoId, hasMaterial: true });
  const courses = [withFiles("A", "A"), withFiles("A1", "A"), withFiles("A2", "A"),
    withFiles("B", "shared"), withFiles("C", "shared"), withFiles("D", "unique"), sample("other")];
  const tree = (repoId: string, paths: string[]) => normalizeGitTree(repoId, "a".repeat(40), "b".repeat(40),
    paths.map(path => ({ path, type: "blob", mode: "100644", sha: "c".repeat(40), size: 10 })));
  const trees = new Map([
    ["A", tree("A", ["笔记/标题.pdf", "笔记/标题.pdf", "笔记/A1/第二讲.pdf", "笔记/A1/A2/不明.pdf"])],
    ["shared", tree("shared", ["笔记/同名.pdf"])],
    ["unique", tree("unique", ["作业/讲解.pdf"])],
  ]);
  const groups = materialTitleIndex(courses, trees);
  assert.deepEqual(Object.fromEntries(groups.map(([code, , , titles]) => [code, titles])), {
    A: ["笔记/标题.pdf"], A1: ["笔记/A1/第二讲.pdf"], D: ["作业/讲解.pdf"],
  });
  assert.deepEqual(courses.map(course => course.aliases), courses.map(() => []));
});

test("按同一次开课筛选，按命中学分排序；0 不等于未知", () => {
  const rows: FilterRows = {
    A: [[0,0,0,"必修","考试",5],[1,1,1,"选修","考查",1]],
    B: [[0,1,1,"必修","考查",0]], C: [[1,1,1,"必修","考查",null]], D: [[0,0,1,"选修","考查",3]],
  };
  const courses = Object.keys(rows).map(sample);
  const directory = { courses, filterRows: rows };
  const filter = (options: SearchOptions) => searchCourses(directory, "", options).map(c => c.code);
  assert.deepEqual(filter({ offeringCollege: "甲院", courseNature: "必修", assessmentMethod: "考查", school: "丁院" }), ["B"]);
  assert.deepEqual(filter({ credit: 0 }), ["B"]);
  assert.deepEqual(filter({ sort: "credit-desc", term: "第三学年春季" }), ["D", "A", "B", "C"]);
  assert.deepEqual(filter({ sort: "credit-asc" }), ["B", "A", "D", "C"]);
});

test("课程和分享只用纯课号，标题描述与规范地址逐课独立，投稿不伪造仓", () => {
  const courses = [sample("A+01"), sample("B/02")];
  const meta = pageMetadata({ courses, plans: [], planFiles: {}, schools: [], terms: [], entryCohorts: [], planVersions: [], offeringColleges: [], filterRows: {} });
  for (const c of courses) {
    const path = detailHref(c.code);
    assert.equal(courseFromPath(path + "/"), c.code);
    const page = meta(path.slice(1) + ".md", "");
    assert.equal(page.url, siteOrigin + path);
    assert.ok(page.title.includes(c.code));
    const html = decoratePage('<head><title>旧</title><meta name="description" content="旧"></head>', page);
    assert.ok(html.includes(`rel="canonical" href="${siteOrigin}${path}"`));
    assert.ok(html.includes(`property="og:url" content="${siteOrigin}${path}"`));
    assert.match(html,/&amp; &quot;专题&quot;/);
    const feedback = new URL(feedbackHref(c)).searchParams.get("body")!;
    assert.ok(feedback.includes(siteOrigin + path));
    assert.doesNotMatch(feedback, /目标资料仓|undefined/);
    assert.ok(new URL(feedbackHref({ ...c, repoId: "ACTUAL" })).searchParams.get("body")!.includes("HIT-Fireworks/ACTUAL"));
  }
});

const file = (path: string, size = 3, repoId = "COURSE"): ResourceFile => ({
  repoId, path, name: path.split("/").at(-1)!, size, commit: "a".repeat(40), treeSha: "b".repeat(40), routeKind: "笔记",
});

test("定位链接留在资料页、保留特殊字符和 PDF 页码；按版本去重和按体积拆包", () => {
  const a = file("笔记/题目 #1 + 2.PDF", 30 * MiB);
  const b = file("笔记/另一讲.pdf", 25 * MiB);
  const large = file("课件/超过上限.pdf", 51 * MiB);
  assert.equal(previewKind(a.name), "pdf");
  assert.equal(previewKind("课程.md"), "markdown");
  assert.equal(previewKind("图.png"), "image");
  assert.equal(previewKind("notes.txt"), "text");
  assert.equal(previewKind("程序.exe"), undefined);
  const url = new URL(fileLocation(siteOrigin, a, 7));
  assert.equal(url.pathname, "/lessons/");
  const saved = new URLSearchParams(url.hash.slice(1));
  assert.equal(saved.get("page"), "7");assert.equal(saved.get("ref"),a.commit);assert.equal(saved.get("file"),a.path);
  assert.deepEqual(archivePlan([a, a, b, large]), { batches: [[a],[b]], oversized: [large], total: 106 * MiB });
  assert.deepEqual(archivePlan(Array.from({length:21},(_,i)=>file(`笔记/${i}.md`))).batches.map(x=>x.length), [20,1]);
});

test("ZIP 核对原字节、中文路径及跨仓同路径；截断和超量不能当成成功件", async () => {
  const a = file("笔记/目录/同名.pdf"), b = file(a.path, 3, "OTHER"), broken = file("试卷/未收全.pdf", 8);
  const savedFetch = globalThis.fetch;
  const signal = new AbortController();
  const requests: string[] = [];
  globalThis.fetch = Object.assign(async (url: Parameters<typeof fetch>[0]) => {
    requests.push(String(url));
    return new Response(new Uint8Array([1, 2, String(url).includes("OTHER") ? 4 : 3]));
  }, { preconnect: savedFetch.preconnect });
  try {
    const packed = await packageFiles([a, b, a, broken], signal.signal, () => {});
    assert.deepEqual(packed.failures, [broken]);
    const zip = unzipSync(new Uint8Array(await packed.archive!.arrayBuffer()));
    assert.deepEqual(Object.keys(zip), [`COURSE/${a.path}`, `OTHER/${b.path}`]);
    assert.deepEqual([...zip[`COURSE/${a.path}`]], [1, 2, 3]);
    assert.deepEqual([...zip[`OTHER/${b.path}`]], [1, 2, 4]);
    assert.equal(requests.length, 3);
    assert.ok(requests.every(url => url.endsWith(`?ref=${a.commit}&direct=1`)));
    await assert.rejects(readFileBytes(file("a", 2), signal.signal, 10), /不符/);
    signal.abort();
    await assert.rejects(packageFiles([a], signal.signal, () => {}), { name: "AbortError" });
    assert.equal(requests.length, 4);
  } finally { globalThis.fetch = savedFetch; }
});

test("扩展预览支持 ZIP 目录清单且不解压执行；分流投稿链接与帮助页元数据完整", async () => {
  assert.equal(previewKind("压缩包.ZIP"), "archive");
  const zipBytes = zipSync({
    "docs/intro.md": new TextEncoder().encode("# 简介"),
    "src/main.py": new TextEncoder().encode("print(42)"),
  });
  const listed = await listZipEntries(zipBytes);
  assert.equal(listed.truncated, false);
  assert.equal(listed.entries.length, 2);
  assert.equal(listed.totalBytes, new TextEncoder().encode("# 简介").byteLength + 9);
  assert.deepEqual(listed.entries.map((e) => e.name), ["docs/intro.md", "src/main.py"]);

  const course = sample("22MA15023");
  assert.equal(webUploadHref("22MA15017"), "https://github.com/HIT-Fireworks/22MA15017/upload/main");
  assert.ok(siteCorrectionHref(course).includes("template=site-correction.yml"));
  assert.ok(arrangementCorrectionHref(course).includes("template=arrangement-correction.yml"));
  assert.equal(copyrightFeedbackHref(), "/privacy/#copyright");

  const meta = pageMetadata({ courses: [course], plans: [], planFiles: {}, schools: [], terms: [], entryCohorts: [], planVersions: [], offeringColleges: [], filterRows: {} });
  for (const [pageFile, keyword] of [
    ["contribute/index.md", "投稿"],
    ["help/index.md", "帮助"],
    ["about/index.md", "关于薪火笔记社"],
    ["privacy/index.md", "隐私"],
    ["updates/index.md", "更新"],
  ] as const) {
    const info = meta(pageFile, "");
    assert.ok(info.title.includes(keyword), `${pageFile}: ${info.title}`);
  }

  const sampleUpdates: SiteUpdatesData = {
    generatedAt: "2026-12-14T08:38:43.285Z",
    registry: { repository: "HIT-Fireworks/fireworks-course-registry-v2", commit: "666f290", generation: 7 },
    stats: { courseCount: 16644, materialCourseCount: 2045, planCount: 4619, repositoryCount: 251, activeRepositoryCount: 74, fileCount: 593 },
    items: [{
      id: "plan-1",
      kind: "plan",
      badge: "计划修订",
      title: "测试 & 同步",
      summary: "覆盖 16,644 门课",
      date: "2026-12-14T08:38:43.285Z",
      href: "/courses/",
    }],
  };
  const rss = renderUpdatesRss(sampleUpdates);
  assert.ok(rss.includes("<rss version=\"2.0\""));
  assert.ok(rss.includes("<title>[计划修订] 测试 &amp; 同步</title>"));
  assert.ok(rss.includes(`${siteOrigin}/feed.xml`));
});
