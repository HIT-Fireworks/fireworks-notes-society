import type { CourseCatalogIndex, CourseCatalogOccurrence } from "./course-catalog";

// Per-course indexes into offeringColleges, schools and terms keep co-occurring
// fields together without duplicating the strings or shipping all plan rows.
export type FilterRow = [number, number, number, string, string, number | null];
export type FilterRows = Record<string, FilterRow[]>;
export type Order = "relevance" | "name" | "credit-desc" | "credit-asc";
export const emptyFacets = (): Facets => ({ nature: "", assessment: "", credit: "", offering: "", order: "relevance" });
export interface Facets { nature: string; assessment: string; credit: string; offering: string; order: Order }

export function projectFilterRows(index: CourseCatalogIndex): FilterRows {
  const courses = new Map(index.courses.map(c => [c.code, c]));
  const schools = new Map(index.plans.map(p => [p.id, p.school]));
  const rows: FilterRows = Object.create(null);
  for (const item of index.occurrences) {
    const c = courses.get(item.courseCode)!;
    const row: FilterRow = [
      c.offeringColleges.indexOf(item.offeringCollege ?? ""),
      c.schools.indexOf(schools.get(item.planId) ?? ""),
      c.terms.indexOf(item.term), item.courseNature ?? "", item.assessmentMethod ?? "", item.credit ?? null,
    ];
    const list = rows[c.code] ??= [];
    if (!list.some(other => other.every((value, i) => value === row[i]))) list.push(row);
  }
  return rows;
}

export function facetChoices(rows: FilterRows) {
  const nature = new Set<string>();
  const assessment = new Set<string>();
  const credits = new Set<number>();
  for (const group of Object.values(rows)) for (const row of group) {
    if (row[3]) nature.add(row[3]);
    if (row[4]) assessment.add(row[4]);
    if (row[5] !== null) credits.add(row[5]);
  }
  return { nature: [...nature].sort(), assessment: [...assessment].sort(), credit: [...credits].sort((a,b) => a-b).map(String) };
}
export function matchesOffering(value: Pick<CourseCatalogOccurrence, "courseNature" | "assessmentMethod" | "credit" | "offeringCollege">, filter: Facets) {
  return (!filter.nature || filter.nature === value.courseNature) &&
    (!filter.assessment || filter.assessment === value.assessmentMethod) &&
    (!filter.credit || filter.credit === String(value.credit)) &&
    (!filter.offering || filter.offering === value.offeringCollege);
}
export function compareCredit(a: number | undefined, b: number | undefined, order: Order) {
  if (a === undefined) return b === undefined ? 0 : 1;
  if (b === undefined) return -1;
  return order === "credit-desc" ? b - a : a - b;
}
