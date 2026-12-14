import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { buildCourseCatalog, type CourseCatalogManifestData } from "../.vitepress/theme/course-catalog.ts";
import { readManifestView } from "../.vitepress/theme/manifest-store.ts";
import { courseCatalogManifestFields, repositoryManifestFields } from "../.vitepress/theme/site-manifest-view.ts";

function fixture(): CourseCatalogManifestData & { source_evidence: unknown[] } {
  const planTraits = {
    program_kind: { value: "本科", status: "confirmed", evidence_refs: ["plan-evidence"] },
    degree_path: { value: "学士", status: "inferred", evidence_refs: ["plan-evidence"] },
    cooperation: { value: "合作办学", status: "confirmed", evidence_refs: ["plan-evidence"] },
    student_population: { value: null, status: "unknown", evidence_refs: [] },
    special_tracks: { value: ["方向甲", "方向乙"], status: "conflicted", evidence_refs: ["plan-evidence"] },
    teaching_languages: { value: ["中文", "英文"], status: "confirmed", evidence_refs: ["plan-evidence"] },
  };
  return {
    classification: {
      schema_version: 1, input_digest: "1".repeat(64), ruleset_digest: "2".repeat(64),
      generator_version: "fixture-v1", taxonomy_version: "fixture-v1",
      gate: { status: "pass", reasons: ["已核验"], approval_refs: ["approval"] },
    },
    curriculum_plans: [
      { plan_id: "curriculum", source_kind: "curriculum", plan_version: "2024版", department_code: "01", school_name: "学院甲", major_code: "A01", major_name: "专业甲", major_full_name: "专业甲（方向）", program_type: "本科", plan_traits: planTraits },
      { plan_id: "execution", source_kind: "execution", entry_cohort: "2025", department_code: "02", school_name: "学院乙", major_code: "B02", major_name: "专业乙", major_full_name: "专业乙（方向）", program_type: "联合培养", plan_traits: planTraits },
    ],
    curriculum_records: [
      { record_id: "record-a", source_plan: "curriculum", course_code: "SITE-A", course_name: "课程别名", recommended_year_semester: "第一学年春季", source_section: "module", relation: { module_id: "模块甲", direction_key: "方向乙", evidence: ["unused"] }, credit: 2.5, total_hours: 40, assessment_method: "考查", course_nature: "选修", course_category: "专业课", offering_college: "开课学院" },
      { source_ordinal: 7, source_plan: "execution", course_code: "SITE-B", course_name: "课程乙", repo_id: "site-view-record-repo", source_section: "main", recommended_year_semester: "第一学年秋季", credit: 3, total_hours: 48 },
    ],
    course_descriptors: [
      { course_code: "SITE-A", course_name: "正式课程甲", repo_id: "ignored-descriptor-repo", course_attributes: { display_badges: [
        { id: "cooperation", label: "合作", hint: "原始提示", order: 2, evidence_refs: ["badge-evidence"] },
        { id: "language", label: "英文", hint: null, order: 4, evidence_refs: [] },
      ], evidence: ["unused-attributes"] }, evidence: ["unused-descriptor"] },
      { course_code: "SITE-B", course_attributes: { display_badges: [] }, evidence: [] },
      { course_code: "SITE-C", course_name: "课程丙", repo_id: "site-view-descriptor-repo", course_attributes: { display_badges: [] }, evidence: [] },
    ],
    repositories: [{ repo_id: "site-view-repository", repo_type: "shared", status: "current", course_codes: ["SITE-A"], display_name: "不得用作课程名", evidence: ["unused-repository"] }],
    source_evidence: [{ id: "plan-evidence", text: "原始证据" }],
  };
}

function storage(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "site-manifest-view-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".fireworks-json"));
  return {
    save(value: unknown, name = "manifest.json") {
      const file = join(root, name);
      writeFileSync(file, JSON.stringify(value));
      return file;
    },
    shard(value: unknown) {
      const bytes = Buffer.from(JSON.stringify(value));
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      writeFileSync(join(root, ".fireworks-json", `${sha256}.json`), bytes);
      return { $fireworks_shards: 1, kind: Array.isArray(value) ? "array" : "object", parts: [{ sha256, bytes: bytes.length }] };
    },
  };
}

test("站点分片视图保留课程身份、安排、徽章及六项原始状态，不保留未使用证据", (t) => {
  const { save, shard } = storage(t);
  const input = fixture();
  const file = save({
    ...input,
    classification: shard(input.classification),
    curriculum_plans: shard(input.curriculum_plans),
    curriculum_records: shard(input.curriculum_records),
    course_descriptors: shard(input.course_descriptors.map((descriptor) => ({ ...descriptor, evidence: shard(descriptor.evidence) }))),
    repositories: shard(input.repositories),
    source_evidence: shard(input.source_evidence),
  });
  const view = readManifestView<CourseCatalogManifestData>(file, courseCatalogManifestFields, true);
  assert.deepEqual(buildCourseCatalog(view), buildCourseCatalog(input));
  assert.ok(!Object.hasOwn(view, "source_evidence"));
  for (const [index, descriptor] of view.course_descriptors.entries()) {
    const original = input.course_descriptors[index].course_attributes as Record<string, unknown>;
    assert.deepEqual(descriptor.course_attributes, { display_badges: original.display_badges });
    assert.ok(!Object.hasOwn(descriptor, "evidence"));
  }
  for (const [index, plan] of view.curriculum_plans.entries()) {
    const original = input.curriculum_plans[index].plan_traits as Record<string, { value: unknown; status: string }>;
    assert.deepEqual(plan.plan_traits, Object.fromEntries(Object.entries(original).map(([key, trait]) => [key, { value: trait.value, status: trait.status }])));
  }
  assert.deepEqual(view.repositories, [{ repo_id: "site-view-repository", course_codes: ["SITE-A"] }]);
});

test("待资源课保留同码安排，不继承同名资料；日程标志而非名称决定是否生成课程", (t) => {
  const { save } = storage(t);
  const input = fixture();
  const pending = { course_code: "PENDING", course_name: "正式课程甲", resource_status: "pending_resources" };
  input.course_descriptors.push(
    { ...pending, course_attributes: { display_badges: [] } },
    { course_code: "REAL", course_name: "考试周", repo_id: "real", course_attributes: { display_badges: [] } },
  );
  const base = { source_plan: "execution", recommended_year_semester: "第三学年春季" };
  input.curriculum_records.push(
    { ...base, ...pending, record_id: "new", course_name: "课程甲别名" },
    { ...base, record_id: "real", course_code: "REAL", course_name: "考试周" },
    { ...base, record_id: "requirement", course_name: "无号要求" },
  );
  const names = ["考试周", "放假", "机动周", "注册周", "选课周"];
  for (const name of names) input.curriculum_records.push({
    ...base, record_id: `schedule:${name}`, record_kind: "schedule", course_name: name,
    course_code: null, source_course_code: "RAW-EVENT",
  });
  const view = readManifestView<CourseCatalogManifestData>(save(input), courseCatalogManifestFields, true);
  const { index, details } = buildCourseCatalog(view);
  const course = details.get("PENDING")!;
  assert.equal(course.resourceStatus, "pending_resources");
  assert.equal(course.repoId, undefined);
  assert.equal(course.hasMaterial, false);
  assert.deepEqual(course.files, []);
  assert.deepEqual(course.repositories, []);
  assert.deepEqual(course.aliases, ["课程甲别名"]);
  assert.deepEqual(course.majors.map((item) => item.occurrenceId), ["new"]);
  assert.equal(details.get("SITE-A")!.repoId, "site-view-repository");
  assert.equal(details.get("REAL")!.name, "考试周");
  assert.equal(details.has("RAW-EVENT"), false);
  assert.deepEqual(index.calendar.map((event) => event.name), names);
  assert.deepEqual(index.occurrences.map((record) => record.courseCode), ["SITE-A", "SITE-B", "PENDING", "REAL"]);
  view.repositories.push({ repo_id: "bad-binding", course_codes: ["PENDING"] });
  assert.throws(() => buildCourseCatalog(view), /待资源课程/);
});

test("仓库视图仅读取资料树所需字段，跳过无关分片但不放松选中分片校验", (t) => {
  const { save, shard } = storage(t);
  const missing = { $fireworks_shards: 1, kind: "array", parts: [{ sha256: "f".repeat(64), bytes: 2 }] };
  const file = save({ repositories: shard(fixture().repositories), course_descriptors: missing });
  assert.deepEqual(readManifestView(file, repositoryManifestFields), {
    repositories: [{ repo_id: "site-view-repository", repo_type: "shared", status: "current" }],
  });
  assert.throws(() => readManifestView(file, repositoryManifestFields, true), /ENOENT/);
  const invalid = save({ repositories: missing }, "selected-missing.json");
  assert.throws(() => readManifestView(invalid, repositoryManifestFields), /ENOENT/);
});

test("站点视图不修复缺失或畸形分类字段，原有验证仍明确拒绝", (t) => {
  const { save } = storage(t);
  const cases: Array<[(input: CourseCatalogManifestData) => void, RegExp]> = [
    [(input) => { input.classification = null; }, /classification.schema_version/],
    [(input) => { input.classification = { ...(input.classification as object), gate: { status: "pass", reasons: [] } }; }, /classification.gate/],
    [(input) => { input.curriculum_plans[0].plan_traits = { ...(input.curriculum_plans[0].plan_traits as object), program_kind: null }; }, /program_kind.status/],
    [(input) => { input.curriculum_plans[0].plan_traits = { ...(input.curriculum_plans[0].plan_traits as object), teaching_languages: { value: "英文", status: "confirmed" } }; }, /teaching_languages.value/],
    [(input) => { input.course_descriptors[0].course_attributes = {}; }, /display_badges/],
    [(input) => { input.course_descriptors[0].course_attributes = { display_badges: null }; }, /display_badges/],
    [(input) => { input.course_descriptors[0].course_attributes = { display_badges: [{ id: "invalid", label: "合作", hint: null, order: 1, evidence_refs: "not-an-array" }] }; }, /display_badges/],
  ];
  for (const [index, [mutate, error]] of cases.entries()) {
    const input = fixture();
    mutate(input);
    const file = save(input, `invalid-${index}.json`);
    const view = readManifestView<CourseCatalogManifestData>(file, courseCatalogManifestFields, true);
    assert.throws(() => buildCourseCatalog(view), error);
  }
});
