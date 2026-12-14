import type { CourseCatalogPlan } from "./course-catalog";

export const planTracks = [
  { value: "elite", label: "英才" },
  { value: "strong_foundation", label: "强基" },
] as const;
export type PlanTrack = (typeof planTracks)[number]["value"];

export function hasPlanTrack(traits: CourseCatalogPlan["planTraits"] | undefined, track: PlanTrack): boolean {
  const tracks = traits?.special_tracks;
  return tracks?.status === "confirmed" && tracks.value?.includes(track) === true;
}

// This describes the evidence status of the existing plan metadata, not a course badge.
const programKindHints = {
  confirmed: "培养类型：Registry 已按来源证据确认。",
  inferred: "培养类型：由 Registry 规则推断，并非教务明示。",
  unknown: "培养类型：Registry 尚无足够证据确认。",
  conflicted: "培养类型：Registry 记录了相互冲突的证据。",
};

export function programKindHint(traits: CourseCatalogPlan["planTraits"] | undefined): string | undefined {
  const status = traits?.program_kind?.status;
  return status && programKindHints[status];
}
