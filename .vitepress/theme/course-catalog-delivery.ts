import { createHash } from "node:crypto";
import { cp, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import type { Plugin } from "vite";
import { getCourseCatalogIndex, getCourseDetailCatalog, getCourseDetailPage, type CourseCatalogIndex, type CourseCatalogOccurrence, type CourseDetailCatalog } from "./course-catalog";
import { getResourceTreeSnapshots, setResourceTreeDirectory } from "./resource-tree-store";
import { materialTitleIndex } from "./material-title-index";
import { projectFilterRows, type FilterRows } from "./course-filters";

const buildStateKey = Symbol.for("fireworks.course-catalog-build.v1");
interface CourseCatalogBuildState { directory: string; catalog?: CourseCatalogDirectory }
const buildState = globalThis as typeof globalThis & { [buildStateKey]?: CourseCatalogBuildState };
export interface CourseCatalogDirectory extends Omit<CourseCatalogIndex, "occurrences" | "calendar"> {
  planFiles: Record<string, string>;
  filterRows: FilterRows;
  materialTitleFile?: string;
}
export interface CoursePlanRecords {
  planId: string;
  occurrences: CourseCatalogOccurrence[];
  calendar?: CourseCatalogIndex["calendar"];
}
export interface CoursePlanBundle { plans: Record<string, CoursePlanRecords> }
export interface CourseCatalogDelivery { directory: CourseCatalogDirectory; files: Map<string, CoursePlanBundle> }

export function buildCourseCatalogDelivery(index: CourseCatalogIndex): CourseCatalogDelivery {
  const { occurrences, calendar, ...summary } = index;
  const planFiles: Record<string, string> = Object.create(null);
  const files = new Map<string, CoursePlanBundle>();
  const byPlan = new Map<string, CoursePlanRecords>();
  for (const plan of index.plans) byPlan.set(plan.id, { planId: plan.id, occurrences: [] });
  for (const occurrence of occurrences) {
    const bundle = byPlan.get(occurrence.planId);
    if (!bundle) throw new Error(`课程记录引用不存在的方案：${occurrence.id}`);
    bundle.occurrences.push(occurrence);
  }
  for (const event of calendar) {
    const bundle = byPlan.get(event.planId);
    if (!bundle) throw new Error(`日程引用不存在的方案：${event.id}`);
    (bundle.calendar ??= []).push(event);
  }
  const targetBytes = 1024 * 1024;
  let bundle: CoursePlanBundle = { plans: Object.create(null) };
  let bytes = Buffer.byteLength('{"plans":{}}');
  let count = 0;
  const flush = () => {
    if (!count) return;
    const url = `/course-plans/${createHash("sha256").update(JSON.stringify(bundle)).digest("hex")}.json`;
    files.set(url, bundle);
    for (const id of Object.keys(bundle.plans)) planFiles[id] = url;
    bundle = { plans: Object.create(null) }; bytes = Buffer.byteLength('{"plans":{}}'); count = 0;
  };
  for (const [id, payload] of byPlan) {
    const entryBytes = Buffer.byteLength(JSON.stringify(id)) + 1 + Buffer.byteLength(JSON.stringify(payload));
    if (count && bytes + 1 + entryBytes > targetBytes) flush();
    bytes += (count ? 1 : 0) + entryBytes; bundle.plans[id] = payload; count++;
  }
  flush();
  return { directory: { ...summary, planFiles, filterRows: projectFilterRows(index) }, files };
}

let cachedIndex: CourseCatalogIndex | undefined;
let cachedDelivery: CourseCatalogDelivery | undefined;
export function getCourseCatalogDelivery(): CourseCatalogDelivery {
  const index = getCourseCatalogIndex();
  if (index !== cachedIndex) { cachedDelivery = buildCourseCatalogDelivery(index); cachedIndex = index; }
  return cachedDelivery!;
}

function prepareData(root: string, script: string, output: string, env?: NodeJS.ProcessEnv): void {
  const child = spawnSync("bun", ["--smol", path.join(root, "scripts", script), output], { cwd: root, env, stdio: "inherit" });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`课程数据准备失败：${script} ${child.signal ? `signal=${child.signal}` : `exit=${child.status}`}`);
}

export function prepareCourseCatalogBuild(): void {
  const root = path.resolve(import.meta.dirname, "../..");
  const cache = path.join(root, ".vitepress/cache");
  mkdirSync(cache, { recursive: true });
  const directory = mkdtempSync(path.join(cache, "course-build-"));
  const resourceTreeDirectory = path.join(directory, "resource-tree");
  try {
    prepareData(root, "build-resource-tree.mts", resourceTreeDirectory);
    setResourceTreeDirectory(resourceTreeDirectory);
    prepareData(root, "write-course-catalog-client.mts", directory, { ...process.env, FIREWORKS_RESOURCE_TREE_DIR: resourceTreeDirectory });
    buildState[buildStateKey] = { directory };
  } catch (error) { rmSync(directory, { recursive: true, force: true }); throw error; }
}

export function getCourseCatalogDirectory(): CourseCatalogDirectory {
  const prepared = buildState[buildStateKey];
  if (!prepared) return getCourseCatalogDelivery().directory;
  return prepared.catalog ??= JSON.parse(readFileSync(path.join(prepared.directory, "course-catalog.json"), "utf8"));
}

async function movePreparedEntry(source: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  try {
    await rename(source, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "EXDEV") throw error;
    await cp(source, target, { recursive: true });
  }
}

export async function publishPreparedCourseCatalog(outDir: string, mpa: boolean): Promise<void> {
  const prepared = buildState[buildStateKey];
  if (!prepared) throw new Error("课程构建数据尚未准备完成");
  try {
    await movePreparedEntry(path.join(prepared.directory, "course-catalog.json"), path.join(outDir, "course-catalog.json"));
    await movePreparedEntry(path.join(prepared.directory, "course-plans"), path.join(outDir, "course-plans"));
    await movePreparedEntry(path.join(prepared.directory, "course-titles"), path.join(outDir, "course-titles"));
    await movePreparedEntry(path.join(prepared.directory, "resource-tree"), path.join(outDir, "resource-tree"));
    // Keep the mutable release manifest outside the versioned tree route.
    await rename(path.join(outDir, "resource-tree/resource-build-meta.json"), path.join(outDir, "site-release.json"));
    if (!mpa) await movePreparedEntry(path.join(prepared.directory, "course-details"), path.join(outDir, "course-details"));
  } finally { delete buildState[buildStateKey]; await rm(prepared.directory, { recursive: true, force: true }); }
}

export function courseDetailFileName(code: string): string { return `${createHash("sha256").update(code).digest("hex")}.json`; }

async function publishCourseDetails(outDir: string): Promise<void> {
  const directory = path.join(outDir, "course-details");
  await mkdir(directory, { recursive: true });
  const catalog = getCourseDetailCatalog();
  for (const code of Object.keys(catalog.courses)) await writeFile(path.join(directory, courseDetailFileName(code)), JSON.stringify(getCourseDetailPage(code, catalog)), "utf8");
}

export async function publishCourseCatalog(outDir: string): Promise<void> {
  await mkdir(outDir, { recursive: true });
  const delivery = getCourseCatalogDelivery();
  await mkdir(path.join(outDir, "course-plans"), { recursive: true });
  const titles = JSON.stringify(materialTitleIndex(delivery.directory.courses, getResourceTreeSnapshots()));
  const digest = createHash("sha256").update(titles).digest("hex");
  const materialTitleFile = `/course-titles/${digest}.json`;
  await mkdir(path.join(outDir, "course-titles"), { recursive: true });
  await writeFile(path.join(outDir, materialTitleFile.slice(1)), titles, "utf8");
  await writeFile(path.join(outDir, "course-catalog.json"), JSON.stringify({ ...delivery.directory, materialTitleFile }), "utf8");
  for (const [url, payload] of delivery.files) await writeFile(path.join(outDir, url.slice(1)), JSON.stringify(payload), "utf8");
  await publishCourseDetails(outDir);
}

function normalizeScope(value: string): string { const scope = value.trim().replace(/^\/+|\/+$/g, ""); return scope ? `/${scope}` : "/"; }
function resourcePageMap(): Record<string, string[]> {
  const file = path.resolve(import.meta.dirname, "../../config/resource-page-repositories.v1.json");
  const document = JSON.parse(readFileSync(file, "utf8")) as { schemaVersion: number; pages: Record<string, { path: string; repoIds: string[] }> };
  if (document.schemaVersion !== 1 || !document.pages) throw new Error("资料页面范围配置无效");
  const result: Record<string, string[]> = Object.create(null);
  for (const [name, page] of Object.entries(document.pages)) {
    if (typeof page?.path !== "string" || page.path !== normalizeScope(page.path) || !Array.isArray(page.repoIds) || page.repoIds.some(id => typeof id !== "string" || !id)) {
      throw new Error(`资料页面范围配置无效：${name}`);
    }
    if (Object.hasOwn(result, page.path)) throw new Error(`资料页面范围重复：${page.path}`);
    result[page.path] = Array.from(new Set(page.repoIds)).sort();
  }
  return result;
}

export function courseCatalogDeliveryPlugin(): Plugin {
  const virtualId = "virtual:course-detail";
  const resolvedId = `\0${virtualId}`;
  const resourcesId = "virtual:repository-resources";
  const resolvedResourcesId = `\0${resourcesId}`;
  let outputDirectory = "";
  const pageMap = JSON.stringify(resourcePageMap());
  return {
    name: "course-catalog-delivery",
    configResolved(config) { outputDirectory = path.resolve(config.root, config.build.outDir); },
    resolveId(id) { if (id === virtualId) return resolvedId; if (id === resourcesId) return resolvedResourcesId; },
    load(id, options) {
      if (id === resolvedResourcesId) {
        const storePath = JSON.stringify(path.resolve(import.meta.dirname, "resource-tree-store.ts"));
        const select = `const normalized=scope.trim().replace(/^\\/+|\\/+$/g,"");const ids=pageMap[normalized?"/"+normalized:"/"];if(!ids)throw new Error("资料范围未配置："+scope);`;
        if (options?.ssr) return `import { getResourceTreeSnapshots } from ${storePath}; const pageMap=${pageMap}; export async function loadRepositoryResources(scope="/"){${select}const snapshots=getResourceTreeSnapshots(ids);return ids.flatMap(repoId=>{const snapshot=snapshots.get(repoId);return snapshot?snapshot.entries.filter(entry=>entry.type==="blob").map(entry=>({repoId,commit:snapshot.commit,treeSha:snapshot.treeSha,path:entry.path,name:entry.name,routeKind:entry.category,size:entry.size??0})):[];});}`;
        return `const pageMap=${pageMap};const cache=globalThis.__fireworksResourceSnapshots??=new Map();export async function loadRepositoryResources(scope="/"){${select}const results=[];for(const repoId of ids){let cached=cache.get(repoId);if(!cached){const head=await fetch("/api/resource-head/"+encodeURIComponent(repoId));if(!head.ok)throw new Error("资料版本读取失败："+head.status);const v=await head.json();const response=await fetch("/resource-tree/v1/"+encodeURIComponent(repoId)+"/"+v.commit+"/"+v.treeSha+".json");if(!response.ok)throw new Error("资料树加载失败："+response.status);const snapshot=await response.json();const files=snapshot.entries.filter(e=>e.type==="blob").map(e=>({repoId,commit:snapshot.commit,treeSha:snapshot.treeSha,path:e.path,name:e.name,routeKind:e.category,size:e.size??0}));cached={snapshot,files};cache.set(repoId,cached);}results.push(...cached.files);}return results;}`;
      }
      if (id !== resolvedId) return;
      const check = `if (!/^[a-f0-9]{64}\\.json$/.test(file)) throw new Error("课程详情地址无效");`;
      if (options?.ssr) return `import { readFile, unlink } from "node:fs/promises";export async function loadCourseDetail(file){${check}const full=${JSON.stringify(path.join(buildState[buildStateKey]?.directory ?? outputDirectory, "course-details") + path.sep)}+file;const data=JSON.parse(await readFile(full,"utf8"));if(process.env.FIREWORKS_PRUNE_COURSE_DETAILS==="1")await unlink(full).catch(()=>{});return data;}`;
      return `export async function loadCourseDetail(file){${check}const response=await fetch("/course-details/"+file);if(!response.ok)throw new Error("课程详情加载失败："+response.status);return response.json();}`;
    },
  };
}
