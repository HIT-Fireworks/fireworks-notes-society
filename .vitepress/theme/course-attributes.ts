import type { CourseDetailData, CourseDetailPlan } from "./course-catalog";

const ordinarySections = new Set(["curriculum-main", "curriculum-requirements", "execution-main", "execution-module"]);
const shortLabel = /^\p{Unified_Ideograph}{2,4}$/u;

export const courseAttributeHints: Readonly<Record<string, string | undefined>> = {
  仅辅修: "这个课程代码的已收录安排全部来自辅修方案。",
  主辅共用: "已确认普通培养安排和明确的辅修方案都使用这个课程代码。",
  含辅修: "已确认有辅修方案安排，但证据不足以认定为仅辅修或主辅共用。",
  共用: "普通培养安排和“双学位与辅修要求”合设栏目都使用这个课程代码；栏目未区分具体用途。",
  合设栏目: "该代码见于“双学位与辅修要求”合设栏目，尚无独立证据确认具体修读身份或与普通安排共用。",
};

/** Never shorten by slicing: an invalid label is not a different valid one. */
export function shortCourseAttributeNames(values: unknown, invalid?: (index: number) => void): string[] | undefined {
  if (!Array.isArray(values)) return;
  let names: string[] | undefined;
  for (const [index, value] of values.entries()) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!shortLabel.test(name)) { invalid?.(index); continue; }
    if (!names) names = [name];
    else if (!names.includes(name)) names.push(name);
  }
  return names;
}

/** Exact codes only. JSON insertion order within each label list is the editorial order. */
export function configuredCourseAttributes(config: unknown, report: (message: string) => void = console.warn): Map<string, readonly string[]> {
  const result = new Map<string, readonly string[]>();
  if (config === undefined) return result; // No optional attributes supplied.
  const reject = (at: string, rule: string) => report(`config/course-attributes.v1.json: ${at} ${rule}；已忽略。`);
  if (!config || typeof config !== "object" || !("schemaVersion" in config) || config.schemaVersion !== 1 || !("byCourseCode" in config)) {
    reject("配置", "需要 schemaVersion: 1 和 byCourseCode 映射");
    return result;
  }
  const rows = config.byCourseCode;
  if (!rows || typeof rows !== "object" || Array.isArray(rows)) {
    reject("byCourseCode", "必须是按完整课程代码索引的对象");
    return result;
  }
  for (const [code, values] of Object.entries(rows)) {
    const at = `byCourseCode[${JSON.stringify(code)}]`;
    if (!Array.isArray(values)) { reject(at, "必须是短名数组"); continue; }
    const labels = shortCourseAttributeNames(values, (i) => reject(`${at}[${i}]`, "短名必须是 2–4 个汉字，不含标点或内部空格"));
    if (labels) result.set(code, labels);
  }
  return result;
}

export function courseAttributeLabels(
  arrangements: ReadonlyArray<Pick<CourseDetailData["majors"][number], "planIndex" | "sourceSection">>,
  plans: ReadonlyArray<Pick<CourseDetailPlan, "programType">>,
  configured?: readonly string[],
): readonly string[] | undefined {
  let minorPlans = 0;
  let hasOrdinary = false;
  let hasJointSection = false;
  for (const { planIndex, sourceSection } of arrangements) {
    const program = plans[planIndex]?.programType;
    if (program === "辅修") minorPlans++;
    else if (sourceSection === "execution-double-degree-minor") hasJointSection = true;
    else if ((program === "本" || program === "专") && ordinarySections.has(sourceSection ?? "")) hasOrdinary = true;
  }

  let usage: string;
  if (minorPlans > 0 && minorPlans === arrangements.length) usage = "仅辅修";
  else if (minorPlans > 0) usage = hasOrdinary ? "主辅共用" : "含辅修";
  // This source section does not distinguish a double degree from a minor.
  else if (hasJointSection) usage = hasOrdinary ? "共用" : "合设栏目";
  else return configured;

  return configured ? [usage, ...configured.filter((label) => label !== usage)] : [usage];
}
