import type { ManifestFields } from "./manifest-store";

export const repositoryManifestFields = {
  repositories: { repo_id: true, repo_type: true, status: true },
} as const satisfies ManifestFields;

const traitFields = { value: true, status: true } as const satisfies ManifestFields;

export const courseCatalogManifestFields = {
  classification: {
    schema_version: true,
    input_digest: true,
    ruleset_digest: true,
    generator_version: true,
    taxonomy_version: true,
    gate: { status: true, reasons: true, approval_refs: true },
  },
  curriculum_plans: {
    plan_id: true,
    source_kind: true,
    entry_cohort: true,
    plan_version: true,
    department_code: true,
    school_name: true,
    major_code: true,
    major_name: true,
    major_full_name: true,
    program_type: true,
    plan_traits: {
      program_kind: traitFields,
      degree_path: traitFields,
      cooperation: traitFields,
      student_population: traitFields,
      special_tracks: traitFields,
      teaching_languages: traitFields,
    },
  },
  curriculum_records: {
    record_kind: true,
    resource_status: true,
    source_plan: true,
    course_code: true,
    course_name: true,
    repo_id: true,
    recommended_year_semester: true,
    source_section: true,
    source_ordinal: true,
    record_id: true,
    relation: { module_id: true, direction_key: true },
    credit: true,
    total_hours: true,
    assessment_method: true,
    course_nature: true,
    course_category: true,
    offering_college: true,
  },
  course_descriptors: {
    resource_status: true,
    course_code: true,
    course_name: true,
    repo_id: true,
    course_attributes: {
      display_badges: {
        id: true,
        label: true,
        hint: true,
        order: true,
        evidence_refs: true,
      },
    },
  },
  repositories: { repo_id: true, course_codes: true },
} as const satisfies ManifestFields;
