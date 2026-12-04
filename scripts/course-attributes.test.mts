import assert from "node:assert/strict";
import { test } from "node:test";
import { shortCourseAttributeNames } from "../.vitepress/theme/course-attributes.ts";
import { buildCourseCatalog, courseSlug, getCourseDetailPage } from "../.vitepress/theme/course-catalog.ts";

// Synthetic Registry v1 records: these values are not claims about real courses.
function syntheticTrait(value: string | string[] | null, status = "unknown") {
  return { value, status, rule_id: "fixture.rule", evidence_refs: ["fixture.evidence"], scope: { source_kind: ["curriculum"] } };
}

function syntheticBadge(id: string, label: string, hint: string | null, order: number) {
  return { id, label, hint, order, evidence_refs: ["fixture.evidence"] };
}

function syntheticManifest() {
  return {
    classification: {
      schema_version: 1,
      input_digest: "1".repeat(64),
      ruleset_digest: "2".repeat(64),
      generator_version: "synthetic-generator-v1",
      taxonomy_version: "synthetic-taxonomy-v1",
      gate: { status: "pass", reasons: [], approval_refs: [] },
    },
    curriculum_plans: [{
      plan_id: "fixture-plan", major_name: "化学(中外合作)", program_type: "辅修",
      plan_traits: {
        program_kind: syntheticTrait("synthetic-minor", "confirmed"),
        degree_path: syntheticTrait(null),
        cooperation: syntheticTrait("synthetic-cooperation", "inferred"),
        student_population: syntheticTrait(null, "conflicted"),
        special_tracks: syntheticTrait(["synthetic-track-b", "synthetic-track-a"], "inferred"),
        teaching_languages: syntheticTrait(null),
        contexts: [{ label: "不应发布", evidence_refs: ["fixture.evidence"] }],
        organization_context: { value: "不应发布" },
      },
    }],
    curriculum_records: [{
      record_id: "fixture-record", source_plan: "fixture-plan", source_section: "execution-double-degree-minor",
      course_code: "SYN/100+F", course_name: "合成教务名称", recommended_year_semester: "第一学年秋季",
    }],
    course_descriptors: [
      { course_code: "SYN/100+F", course_name: "合成教务名称", course_attributes: { display_badges: [
        syntheticBadge("second", "乙项", "本课程的乙项提示", 10),
        syntheticBadge("first", "甲项", "本课程的甲项提示", 20),
      ] } },
      { course_code: "SYN/100", course_name: "合成教务名称", course_attributes: { display_badges: [] } },
      { course_code: "syn/100+f", course_name: "合成教务名称", course_attributes: { display_badges: [
        syntheticBadge("second", "乙项", "另一个完整代码的提示", 20),
      ] } },
    ],
    repositories: [{ repo_id: "synthetic-shared", course_codes: ["SYN/100+F", "SYN/100", "syn/100+f"] }],
  };
}

test("格式守卫只保留完整短名，不猜测、不截前缀、不把对象变成名称", () => {
  assert.deepEqual(shortCourseAttributeNames([" 研讨 ", "实验", "研讨", "一句很长的说明", "课", "双/辅", "甲 乙", "A类", { label: "甲项" }, null]), ["研讨", "实验"]);
  for (const input of [undefined, null, "研讨", { label: "研讨" }, [], ["一句很长的说明"]]) {
    assert.equal(shortCourseAttributeNames(input), undefined);
  }
});

test("徽章按完整课程代码投影，保留上游数组次序及本课程提示", () => {
  const result = buildCourseCatalog(syntheticManifest());
  const course = result.index.courses.find((item) => item.code === "SYN/100+F")!;
  assert.deepEqual(course.attributeLabels, ["乙项", "甲项"]);
  assert.deepEqual(course.attributeHints, { 乙项: "本课程的乙项提示", 甲项: "本课程的甲项提示" });
  assert.deepEqual(result.details.get(course.code)!.attributeHints, course.attributeHints);
  assert.deepEqual(result.details.get("syn/100+f")!.attributeHints, { 乙项: "另一个完整代码的提示" });
  const empty = result.details.get("SYN/100")!;
  assert.equal(empty.attributeLabels, undefined);
  assert.equal(empty.attributeHints, undefined);
  assert.ok(!Object.hasOwn(empty, "attributeLabels"));
  assert.ok(!Object.hasOwn(empty, "attributeHints"));
  const page = getCourseDetailPage(course.code, { plans: result.detailPlans, courses: Object.fromEntries(result.details) });
  assert.deepEqual(page.course.attributeLabels, course.attributeLabels);
  assert.deepEqual(page.course.attributeHints, course.attributeHints);
  assert.equal(course.name, "合成教务名称");
  assert.equal(page.course.name, course.name);
  assert.deepEqual(course.aliases, []);
  assert.equal(courseSlug(course.code), "SYN%2F100%2BF");
});

test("同序徽章保持上游次序，倒序徽章拒绝整份输入而非自行重排", () => {
  const fixture = syntheticManifest();
  const badges = fixture.course_descriptors[0].course_attributes.display_badges;
  badges[1].order = badges[0].order;
  assert.deepEqual(buildCourseCatalog(fixture).details.get("SYN/100+F")!.attributeLabels, ["乙项", "甲项"]);
  badges[1].order = badges[0].order - 1;
  assert.throws(() => buildCourseCatalog(fixture), /course_attributes.display_badges/);
});

test("空提示只省略对应键，不删除徽章或制造占位提示", () => {
  const fixture = syntheticManifest();
  const badges = fixture.course_descriptors[0].course_attributes.display_badges;
  badges[0].hint = null;
  const mixed = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.deepEqual(mixed.attributeLabels, ["乙项", "甲项"]);
  assert.deepEqual(mixed.attributeHints, { 甲项: "本课程的甲项提示" });
  badges[1].hint = null;
  const noHints = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.deepEqual(noHints.attributeLabels, ["乙项", "甲项"]);
  assert.ok(!Object.hasOwn(noHints, "attributeHints"));
  badges[1].hint = "";
  assert.deepEqual(buildCourseCatalog(fixture).details.get("SYN/100+F")!.attributeHints, { 甲项: "" });
});

test("开课安排反序或重复、专业名称和培养字段均不改变权威课程徽章", () => {
  const fixture = syntheticManifest();
  const expected = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  fixture.curriculum_records = Array.from({ length: 3 }, (_, index) => ({ ...fixture.curriculum_records[0], record_id: `synthetic-repeat-${index}` })).reverse();
  fixture.curriculum_plans[0].major_name = "完全不同的专业名称";
  fixture.curriculum_plans[0].program_type = "本";
  const actual = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.deepEqual(actual.attributeLabels, expected.attributeLabels);
  assert.deepEqual(actual.attributeHints, expected.attributeHints);
  assert.equal(actual.name, expected.name);
  assert.deepEqual(actual.aliases, expected.aliases);
  assert.equal(actual.majors.length, 3);
  fixture.course_descriptors[0].course_attributes.display_badges = [];
  fixture.curriculum_plans[0].major_name = "化学(中外合作)";
  fixture.curriculum_plans[0].program_type = "辅修";
  const clear = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.equal(clear.attributeLabels, undefined);
  assert.equal(clear.attributeHints, undefined);
});

test("方案只发布六个原键的值和状态，不抹去未知、推导或冲突", () => {
  const fixture = syntheticManifest();
  fixture.curriculum_plans.push({ ...fixture.curriculum_plans[0], plan_id: "other-plan", plan_traits: {
    ...fixture.curriculum_plans[0].plan_traits,
    program_kind: syntheticTrait(null),
    teaching_languages: syntheticTrait(["synthetic-language"], "confirmed"),
  } });
  const result = buildCourseCatalog(fixture);
  const expected = {
    program_kind: { value: "synthetic-minor", status: "confirmed" },
    degree_path: { value: null, status: "unknown" },
    cooperation: { value: "synthetic-cooperation", status: "inferred" },
    student_population: { value: null, status: "conflicted" },
    special_tracks: { value: ["synthetic-track-b", "synthetic-track-a"], status: "inferred" },
    teaching_languages: { value: null, status: "unknown" },
  };
  assert.deepEqual(result.index.plans.find((plan) => plan.id === "fixture-plan")!.planTraits, expected);
  assert.deepEqual(result.detailPlans.find((plan) => plan.id === "fixture-plan")!.planTraits, expected);
  assert.deepEqual(result.index.plans.find((plan) => plan.id === "other-plan")!.planTraits.program_kind, { value: null, status: "unknown" });
  const page = getCourseDetailPage("SYN/100+F", { plans: result.detailPlans, courses: Object.fromEntries(result.details) });
  assert.deepEqual(page.plans.map((plan) => plan.id), ["fixture-plan"]);
  assert.deepEqual(page.plans[0].planTraits, expected);
});

test("仅规则版本变化可以更新提示和徽章，清空徽章不保留旧值或占位", () => {
  const fixture = syntheticManifest();
  const original = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  fixture.classification.ruleset_digest = "3".repeat(64);
  fixture.course_descriptors[0].course_attributes.display_badges = [syntheticBadge("third", "丙项", "新规则给本课程的提示", 1)];
  const updated = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.deepEqual(updated.attributeLabels, ["丙项"]);
  assert.deepEqual(updated.attributeHints, { 丙项: "新规则给本课程的提示" });
  assert.equal(updated.name, original.name);
  assert.equal(courseSlug(updated.code), courseSlug(original.code));
  fixture.classification.ruleset_digest = "4".repeat(64);
  fixture.course_descriptors[0].course_attributes.display_badges = [];
  const clear = buildCourseCatalog(fixture).details.get("SYN/100+F")!;
  assert.equal(clear.attributeLabels, undefined);
  assert.equal(clear.attributeHints, undefined);
  assert.deepEqual(original.attributeLabels, ["乙项", "甲项"]);
});

test("根分类缺失、版本不支持、摘要无效及未通过的发布门均拒绝整份输入", () => {
  const valid = syntheticManifest().classification;
  const invalid: unknown[] = [
    undefined, null, [], {}, { ...valid, schema_version: 2 }, { ...valid, schema_version: "1" },
    { ...valid, input_digest: "A".repeat(64) }, { ...valid, ruleset_digest: "a".repeat(63) },
    { ...valid, input_digest: null }, { ...valid, ruleset_digest: 1 },
    { ...valid, generator_version: "" }, { ...valid, taxonomy_version: null },
    { ...valid, gate: undefined }, { ...valid, gate: { status: "pass" } },
    { ...valid, gate: { status: "pass", reasons: "none", approval_refs: [] } },
    ...["review_required", "blocked", "unknown"].map((status) => ({ ...valid, gate: { ...valid.gate, status } })),
  ];
  for (const classification of invalid) {
    assert.throws(() => buildCourseCatalog({ ...syntheticManifest(), classification }), /Registry classification/, JSON.stringify(classification));
  }
});

test("缺少或不支持的方案投影不回退到专业名称或原始培养字段", () => {
  const fixture = syntheticManifest();
  const traits = fixture.curriculum_plans[0].plan_traits;
  for (const plan_traits of [undefined, null, [], {},
    { ...traits, degree_path: undefined },
    { ...traits, cooperation: { value: "synthetic", status: "unrecognized" } },
    { ...traits, program_kind: { value: ["synthetic"], status: "confirmed" } },
    { ...traits, special_tracks: { value: "synthetic", status: "confirmed" } },
    { ...traits, teaching_languages: { value: [null], status: "unknown" } },
  ]) {
    assert.throws(() => buildCourseCatalog({ ...fixture, curriculum_plans: [{ ...fixture.curriculum_plans[0], plan_traits }] }), /plan_traits/);
  }
});

test("课程投影必须完整且不能静默过滤错误标签或猜测近似代码", () => {
  const fixture = syntheticManifest();
  const badge = fixture.course_descriptors[0].course_attributes.display_badges[0];
  const tail = syntheticBadge("tail", "丁项", "完整尾项提示", 30);
  for (const course_attributes of [undefined, null, [], {}, { display_badges: null }, { display_badges: "乙项" },
    ...[null, "乙项", {}, { ...tail, label: "一句很长的说明" }, { ...tail, label: " 乙项 " },
      { ...tail, hint: undefined }, { ...tail, order: "20" }, { ...tail, id: "" },
      { ...tail, evidence_refs: "fixture.evidence" }].map((invalid) => ({ display_badges: [badge, invalid] })),
    { display_badges: [badge, { ...tail, id: badge.id }] },
    { display_badges: [badge, { ...tail, label: badge.label }] },
  ]) {
    assert.throws(() => buildCourseCatalog({ ...fixture, course_descriptors: [{ ...fixture.course_descriptors[0], course_attributes }, ...fixture.course_descriptors.slice(1)] }), /course_attributes.display_badges/);
  }
  assert.throws(() => buildCourseCatalog({ ...fixture, course_descriptors: fixture.course_descriptors.slice(1) }), /SYN\/100\+F/);
});
