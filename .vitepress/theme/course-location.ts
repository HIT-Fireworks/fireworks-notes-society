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
interface Arrival { to: string; from: string; at: number; keyword?: string; plan?: boolean; back?: boolean }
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
