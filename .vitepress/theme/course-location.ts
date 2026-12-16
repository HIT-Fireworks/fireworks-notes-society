import type { CourseCatalogCourse } from "./course-catalog";

export const issueBase = "https://github.com/HIT-Fireworks/fireworks-notes-society/issues/new";
export const siteOrigin = "https://fireworks.jwyihao.top";
export function feedbackHref(course?: Pick<CourseCatalogCourse, "code" | "name" | "repoId">, missing = "") {
  const issue = new URL(issueBase);
  if (course) {
    issue.searchParams.set("title", `[资料线索] ${course.code} ${course.name}`);
    issue.searchParams.set("body", [
      `课号：${course.code}`, `课名：${course.name}`,
      `课程页：${siteOrigin}/courses/${encodeURIComponent(course.code)}`,
      ...(course.repoId ? [`目标资料仓：https://github.com/HIT-Fireworks/${course.repoId}`] : []),
      "", "资料类别与描述：", "适用年级或版本：", "来源与授权说明：", "请勿填写学号、联系方式或其他个人信息。",
    ].join("\n"));
  } else {
    issue.searchParams.set("title", `[缺课或链接失效] ${missing}`);
    issue.searchParams.set("body", `课程代码或名称：${missing}\n问题说明：\n请勿填写个人信息。`);
  }
  return issue.href;
}

export function webUploadHref(repoId: string) {
  return `https://github.com/HIT-Fireworks/${encodeURIComponent(repoId)}/upload/main`;
}

export function siteCorrectionHref(course?: Pick<CourseCatalogCourse, "code" | "name">, pageUrl = "") {
  const issue = new URL(issueBase);
  issue.searchParams.set("template", "site-correction.yml");
  issue.searchParams.set("title", course ? `[网页纠错] ${course.code} ${course.name}` : "[网页纠错] 页面内容或交互问题");
  issue.searchParams.set("body", [
    ...(course ? [`课号：${course.code}`, `课名：${course.name}`, `页面地址：${siteOrigin}/courses/${encodeURIComponent(course.code)}`] : pageUrl ? [`页面地址：${pageUrl}`] : []),
    "", "问题描述：", "复现步骤或期望结果：", "请勿填写学号、联系方式或其他个人信息。",
  ].join("\n"));
  return issue.href;
}

export function arrangementCorrectionHref(course?: Pick<CourseCatalogCourse, "code" | "name">) {
  const issue = new URL(issueBase);
  issue.searchParams.set("template", "arrangement-correction.yml");
  issue.searchParams.set("title", course ? `[教学安排纠错] ${course.code} ${course.name}` : "[教学安排纠错] 教学计划与排课差异");
  issue.searchParams.set("body", [
    ...(course ? [`课号：${course.code}`, `课名：${course.name}`, `课程页：${siteOrigin}/courses/${encodeURIComponent(course.code)}`] : []),
    "", "入学年级或方案版本：", "学院与专业（含专业代码）：", "具体差异（学分 / 学期 / 性质 / 考核方式 / 缺课等）：", "教务来源或核对依据：", "请勿填写学号、联系方式或其他个人信息。",
  ].join("\n"));
  return issue.href;
}

export function copyrightFeedbackHref() {
  return "/privacy/#copyright";
}

export function detailHref(code: string) {
  return `/courses/${encodeURIComponent(code)}`;
}

export function courseFromPath(path: string): string {
  const match = /^\/courses\/([^/]+)\/?$/.exec(path);
  if (!match) return "";
  try { return decodeURIComponent(match[1]).replace(/\.html$/, "").slice(0, 100); }
  catch { return ""; }
}

// One navigation only. Filters and scroll belong to the list history entry,
// never to a course, an origin-wide last visit, or a URL.
export interface RememberedPlan {
  id: string;
  sourceKind: "curriculum" | "execution";
  identity: string;
  departmentCode: string;
  school: string;
  majorCode: string;
  majorName: string;
  programType?: string;
  term?: string;
  savedAt: number;
}

const planStorageKey = "fw:last-plan";
export function saveRememberedPlan(plan: Omit<RememberedPlan, "savedAt">) {
  try {
    localStorage.setItem(planStorageKey, JSON.stringify({ ...plan, savedAt: Date.now() }));
  } catch { /* 隐私模式下可继续浏览 */ }
}
export function readRememberedPlan(): RememberedPlan | undefined {
  try {
    const raw = localStorage.getItem(planStorageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<RememberedPlan>;
    if (!parsed || typeof parsed.id !== "string" || !parsed.id ||
        (parsed.sourceKind !== "execution" && parsed.sourceKind !== "curriculum") ||
        typeof parsed.majorName !== "string") return;
    return {
      id: parsed.id,
      sourceKind: parsed.sourceKind,
      identity: typeof parsed.identity === "string" ? parsed.identity : "",
      departmentCode: typeof parsed.departmentCode === "string" ? parsed.departmentCode : "",
      school: typeof parsed.school === "string" ? parsed.school : "",
      majorCode: typeof parsed.majorCode === "string" ? parsed.majorCode : "",
      majorName: parsed.majorName,
      programType: typeof parsed.programType === "string" ? parsed.programType : undefined,
      term: typeof parsed.term === "string" ? parsed.term : undefined,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
    };
  } catch { return; }
}
export function clearRememberedPlan() {
  try { localStorage.removeItem(planStorageKey); } catch { /* ignore */ }
}
export function clearAllLocalPreferences() {
  try {
    localStorage.removeItem(planStorageKey);
    sessionStorage.removeItem(key);
  } catch { /* ignore */ }
}

interface Arrival {
  to: string;
  from: string;
  at: number;
  keyword?: string;
  plan?: boolean;
  back?: boolean;
  planId?: string;
  sourceKind?: "curriculum" | "execution";
  identity?: string;
  departmentValue?: string;
  term?: string;
}
const key = "fw:next-navigation";
function remember(data: Omit<Arrival, "from" | "at">) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...data, from: location.href, at: Date.now() }));
  } catch { /* Navigation also works without storage. */ }
}
export function openCatalog(keyword = "", plan = false) {
  remember({ to: "/courses/", keyword, plan });
  location.assign("/courses/");
}
export function openRememberedPlan(plan: RememberedPlan) {
  remember({
    to: "/courses/",
    plan: true,
    planId: plan.id,
    sourceKind: plan.sourceKind,
    identity: plan.identity,
    departmentValue: `${plan.departmentCode}\0${plan.school}`,
    term: plan.term,
  });
  location.assign("/courses/");
}
export function fromCatalog(target: string) {
  remember({ to: target, back: true });
}
export function consumeArrival(): Arrival | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return;
    const entry: Arrival = JSON.parse(raw);
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    if (nav?.type !== "navigate" || entry.to !== location.pathname || entry.from !== document.referrer ||
        Date.now() - entry.at > 120000) return;
    return entry;
  } catch { return; }
}
