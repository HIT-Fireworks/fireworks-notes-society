import type { CourseDetailData, CourseDetailPlan } from "./course-catalog";

const ordinarySections = new Set(["curriculum-main", "curriculum-requirements", "execution-main", "execution-module"]);

/** Exact codes only. JSON insertion order within each label list is the editorial order. */
export function configuredCourseAttributes(config: unknown): Map<string, readonly string[]> {
  const result = new Map<string, readonly string[]>();
  if (!config || typeof config !== "object" || !("schemaVersion" in config) || config.schemaVersion !== 1 || !("byCourseCode" in config)) return result;
  const rows = config.byCourseCode;
  if (!rows || typeof rows !== "object" || Array.isArray(rows)) return result;
  for (const [code, values] of Object.entries(rows)) {
    if (!Array.isArray(values)) continue;
    const labels = new Set<string>();
    for (const value of values) {
      if (typeof value === "string" && value.trim()) labels.add(value.trim());
    }
    if (labels.size) result.set(code, [...labels]);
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
  else if (minorPlans > 0) usage = hasOrdinary ? "普通与辅修共用" : "含辅修安排";
  // This source section does not distinguish a double degree from a minor.
  else if (hasJointSection) usage = hasOrdinary ? "普通与双学位/辅修共用" : "含双学位/辅修安排";
  else return configured;

  return configured ? [usage, ...configured.filter((label) => label !== usage)] : [usage];
}
