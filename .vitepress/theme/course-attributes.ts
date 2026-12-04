const shortLabel = /^\p{Unified_Ideograph}{2,4}$/u;
const digest = /^[a-f0-9]{64}$/;

export type PlanTraitStatus = "confirmed" | "inferred" | "unknown" | "conflicted";
type PlanTrait<T> = { value: T | null; status: PlanTraitStatus };

export interface CoursePlanTraits {
  program_kind: PlanTrait<string>;
  degree_path: PlanTrait<string>;
  cooperation: PlanTrait<string>;
  student_population: PlanTrait<string>;
  special_tracks: PlanTrait<readonly string[]>;
  teaching_languages: PlanTrait<readonly string[]>;
}

/** Format only: never infer a label or shorten one by taking a prefix. */
export function shortCourseAttributeNames(values: unknown): string[] | undefined {
  if (!Array.isArray(values)) return;
  let names: string[] | undefined;
  for (const value of values) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!shortLabel.test(name)) continue;
    if (!names) names = [name];
    else if (!names.includes(name)) names.push(name);
  }
  return names;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function fail(at: string): never {
  throw new Error(`Registry classification 无效：${at}`);
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export function assertClassification(value: unknown): void {
  const classification = object(value);
  if (classification?.schema_version !== 1) fail("classification.schema_version");
  for (const key of ["input_digest", "ruleset_digest"]) {
    if (typeof classification[key] !== "string" || !digest.test(classification[key])) fail(`classification.${key}`);
  }
  for (const key of ["generator_version", "taxonomy_version"]) {
    if (typeof classification[key] !== "string" || !classification[key].trim()) fail(`classification.${key}`);
  }
  const gate = object(classification.gate);
  if (gate?.status !== "pass") fail("classification.gate.status 必须为 pass");
  if (!strings(gate.reasons) || !strings(gate.approval_refs)) fail("classification.gate");
}

/** Only the six public value/status pairs; evidence remains in the Registry. */
export function projectPlanTraits(value: unknown, planId: string): CoursePlanTraits {
  const traits = object(value);
  const at = `curriculum_plans[${JSON.stringify(planId)}].plan_traits`;
  if (!traits) fail(at);
  function trait(key: string): Record<string, unknown> & { status: PlanTraitStatus } {
    const item = object(traits![key]);
    const status = item?.status;
    if (status !== "confirmed" && status !== "inferred" && status !== "unknown" && status !== "conflicted") fail(`${at}.${key}.status`);
    return item as Record<string, unknown> & { status: PlanTraitStatus };
  }
  function scalar(key: string): PlanTrait<string> {
    const item = trait(key);
    if (item.value !== null && typeof item.value !== "string") fail(`${at}.${key}.value`);
    return { value: item.value, status: item.status };
  }
  function list(key: string): PlanTrait<readonly string[]> {
    const item = trait(key);
    if (item.value !== null && !strings(item.value)) fail(`${at}.${key}.value`);
    return { value: item.value, status: item.status };
  }
  return {
    program_kind: scalar("program_kind"),
    degree_path: scalar("degree_path"),
    cooperation: scalar("cooperation"),
    student_population: scalar("student_population"),
    special_tracks: list("special_tracks"),
    teaching_languages: list("teaching_languages"),
  };
}

/** The Registry array is already ordered. Do not sort, infer, or merge badges. */
export function projectCourseAttributes(value: unknown, code: string): {
  attributeLabels?: readonly string[];
  attributeHints?: Readonly<Record<string, string>>;
} {
  const badges = object(value)?.display_badges;
  const at = `course_descriptors[${JSON.stringify(code)}].course_attributes.display_badges`;
  if (!Array.isArray(badges)) fail(at);
  if (!badges.length) return {};
  const attributeLabels: string[] = [];
  let attributeHints: Record<string, string> | undefined;
  const ids = new Set<string>();
  let previousOrder = -Infinity;
  for (const [index, raw] of badges.entries()) {
    const badge = object(raw);
    if (!badge || typeof badge.id !== "string" || !badge.id.trim() || ids.has(badge.id) ||
        typeof badge.label !== "string" || !shortLabel.test(badge.label) || attributeLabels.includes(badge.label) ||
        (badge.hint !== null && typeof badge.hint !== "string") || typeof badge.order !== "number" || !Number.isFinite(badge.order) || badge.order < previousOrder ||
        !strings(badge.evidence_refs)) fail(`${at}[${index}]`);
    previousOrder = badge.order;
    ids.add(badge.id);
    attributeLabels.push(badge.label);
    if (badge.hint !== null) (attributeHints ??= {})[badge.label] = badge.hint;
  }
  return attributeHints ? { attributeLabels, attributeHints } : { attributeLabels };
}
