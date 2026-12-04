import { mount, flushPromises, type DOMWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import CourseDetail from "../../.vitepress/theme/components/CourseDetail.vue";
import CourseExplorer from "../../.vitepress/theme/components/CourseExplorer.vue";
import CourseNameLine from "../../.vitepress/theme/components/CourseNameLine.vue";
import { buildCourseCatalog, getCourseDetailPage } from "../../.vitepress/theme/course-catalog";
import { buildCourseCatalogDelivery } from "../../.vitepress/theme/course-catalog-delivery";
import { installPrimeVue } from "../../.vitepress/theme/primevue";

const minorCode = "22PH22006F", ordinaryCode = "22PH22010";
const chemistryCode = "22CC22010C", sharedCode = "22AD16001";
const jointCode = "13SD11200800", tradeCode = "EM32909";
const orderedCode = "COOP-ORDER";
const semester = "第一学年秋季";
// Synthetic v1 Registry publication. The plans deliberately do not explain
// the full course projection: a site-side inference would fail these tests.
const badgeLabels = new Map<string, string[]>([
  [minorCode, ["仅辅修"]], [ordinaryCode, []], [jointCode, ["共用", "必修"]],
  [chemistryCode, ["中外合作"]], [sharedCode, []], [tradeCode, []],
  [orderedCode, ["共用", "中外合作", "研讨", "实验"]],
]);
const fixtureHint = (code: string, label: string) => label === "必修" ? null : `测试 Registry 对 ${code} 的${label}说明`;
const unknownTrait = { value: null, status: "unknown", rule_id: null, scope: {}, evidence_refs: [] };
const model = buildCourseCatalog({
  classification: { schema_version: 1, input_digest: "a".repeat(64), ruleset_digest: "b".repeat(64), generator_version: "synthetic-v1", taxonomy_version: "synthetic-v1", gate: { status: "pass", reasons: [], approval_refs: [] } },
  curriculum_plans: [
    { plan_id: "physics-minor", major_name: "应用物理学", program_type: "辅修", school_name: "物理学院", department_code: "32" },
    { plan_id: "physics", major_name: "应用物理学", program_type: "本", school_name: "物理学院", department_code: "32" },
    { plan_id: "chemistry-coop", major_name: "化学(中外合作)", program_type: "本", school_name: "化工与化学学院", department_code: "25" },
    { plan_id: "trade", major_name: "国际经济与贸易", program_type: "本", school_name: "经济与管理学院", department_code: "07" },
  ].map((plan) => ({ ...plan, plan_version: "2022版", plan_traits: {
    program_kind: { ...unknownTrait, status: "inferred", value: "synthetic-program", rule_id: "fixture", evidence_refs: [plan.plan_id] },
    degree_path: unknownTrait, cooperation: unknownTrait, student_population: unknownTrait,
    special_tracks: unknownTrait, teaching_languages: unknownTrait, contexts: [], organization_context: {},
  } })),
  curriculum_records: [
    [minorCode, "光学", "physics-minor", "curriculum-main"],
    [ordinaryCode, "光学", "physics", "curriculum-main"],
    [jointCode, "光学(双语)", "physics", "execution-main"],
    [jointCode, "光学(双语)", "physics", "execution-double-degree-minor"],
    [chemistryCode, "无机化学", "chemistry-coop", "curriculum-main"],
    [sharedCode, "军事理论", "chemistry-coop", "curriculum-main"],
    [sharedCode, "军事理论", "physics", "curriculum-main"],
    [tradeCode, "国际税收", "trade", "curriculum-main"],
    // A synthetic course exercises both automatic labels without changing a real course's identity.
    [orderedCode, "合作课程标签排序", "chemistry-coop", "curriculum-main"],
    [orderedCode, "合作课程标签排序", "chemistry-coop", "execution-double-degree-minor"],
  ].map(([course_code, course_name, source_plan, source_section]) => ({
    course_code, course_name, source_plan, source_section,
    record_id: `${source_plan}:${source_section}:${course_code}`,
    recommended_year_semester: semester,
  })),
  course_descriptors: [...badgeLabels].map(([course_code, labels]) => ({ course_code, course_attributes: {
    display_badges: labels.map((label, order) => ({ id: `synthetic.${order}`, label, order, hint: fixtureHint(course_code, label), evidence_refs: [course_code] })),
  } })),
  repositories: [],
});
const delivery = buildCourseCatalogDelivery(model.index);
const detail = { plans: model.detailPlans, courses: Object.fromEntries(model.details) };
const global = { plugins: [installPrimeVue] };
const explorer = () => mount(CourseExplorer, { props: { catalog: delivery.directory }, global });
const badgeContent = (node: Pick<DOMWrapper<Element>, "findAll">) => node.findAll(".course-attribute").map((badge) => ({
  label: badge.text(), title: badge.attributes("title"),
}));

afterEach(() => vi.restoreAllMocks());

describe("课程属性与教务课名分开呈现", () => {
  it("旧目录里的长文案不渲染也不截断，说明只在标题提示里", async () => {
    const line = mount(CourseNameLine, {
      props: { labels: ["普通与双学位/辅修共用", "共用", "中外合作", "必修", "共用", "中外合作"], hints: {
        共用: "来自 Registry 的合设栏目提示", 中外合作: "来自 Registry 的中外合作提示",
      } },
      slots: { default: "<h1>光学(双语)</h1>" },
    });
    try {
      expect(line.findAll(".course-attribute").map((b) => b.text())).toEqual(["共用", "中外合作", "必修"]);
      expect(line.get(".course-attribute").attributes("title")).toContain("合设栏目");
      expect(line.text()).not.toContain("合设栏目");
      const cooperation = line.findAll(".course-attribute").find((badge) => badge.text() === "中外合作")!;
      const hint = cooperation.attributes("title");
      expect(hint).toContain("中外合作");
      expect(hint).not.toBe("中外合作");
      expect(line.text()).not.toContain(hint);
      expect(line.text()).not.toContain("普通与双学位/辅修共用");
      await line.setProps({ labels: ["主/辅", "一段很长的配置说明", "…"] });
      expect(line.find(".course-name-line").exists()).toBe(false);
      expect(line.text()).toBe("光学(双语)");
    } finally { line.unmount(); }
  });

  it("同名不同码仍独立可搜索，属性不成为搜索词，空标签不留容器", async () => {
    const page = explorer();
    try {
      const input = page.get('input[aria-label="搜索课程名称或代码"]');
      await input.setValue("光学");
      const ordinary = page.get(`a[href="/courses/${ordinaryCode}"]`);
      const minor = page.get(`a[href="/courses/${minorCode}"]`);
      expect([minor.get("h2").text(), ordinary.get("h2").text()]).toEqual(["光学", "光学"]);
      expect(minor.findAll(".course-attribute").map((badge) => badge.text())).toEqual(["仅辅修"]);
      expect(ordinary.find(".course-name-line").exists()).toBe(false);
      expect(ordinary.find(".course-attribute").exists()).toBe(false);
      await input.setValue("仅辅修");
      expect(page.find(".course-card").exists()).toBe(false);
      await input.setValue("中外合作");
      expect(page.find(".course-card").exists()).toBe(false);
      await input.setValue(ordinaryCode);
      expect(page.get(".course-card").attributes("href")).toBe(`/courses/${ordinaryCode}`);
    } finally { page.unmount(); }
  });

  it.each([
    { code: chemistryCode, name: "无机化学", planId: "chemistry-coop", labels: ["中外合作"] },
    { code: tradeCode, name: "国际税收", planId: "trade", labels: [] },
    { code: sharedCode, name: "军事理论", planId: "chemistry-coop", labels: [] },
    { code: sharedCode, name: "军事理论", planId: "physics", labels: [] },
    { code: jointCode, name: "光学(双语)", planId: "physics", labels: ["共用", "必修"] },
    { code: minorCode, name: "光学", planId: "physics-minor", labels: ["仅辅修"] },
    { code: ordinaryCode, name: "光学", planId: "physics", labels: [] },
    { code: orderedCode, name: "合作课程标签排序", planId: "chemistry-coop", labels: ["共用", "中外合作", "研讨", "实验"] },
  ])("$code 在 $planId 的目录、计划列表和详情保持相同课名、短标签顺序与提示", async ({ code, name, planId, labels }) => {
    const page = explorer();
    const coursePage = mount(CourseDetail, { props: getCourseDetailPage(code, detail), global });
    try {
      const card = page.get(`#course-search-panel a[href="/courses/${code}"]`);
      const directoryBadges = badgeContent(card);
      expect(card.get("h2").text()).toBe(name);
      expect(directoryBadges.map((badge) => badge.label)).toEqual(labels);
      const bundle = delivery.files.get(delivery.directory.planFiles[planId]);
      vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(bundle)));
      await page.get("#course-mode-plan").trigger("click");
      const choose = async (label: string, value: string) => {
        const control = page.findAllComponents({ name: "Select" }).find((item) => item.props("ariaLabel") === label);
        expect(control).toBeDefined();
        control!.vm.$emit("update:modelValue", value);
        await nextTick();
      };
      const plan = model.index.plans.find((item) => item.id === planId)!;
      await choose("计划培养学院", `${plan.departmentCode}\0${plan.school}`);
      await choose("专业", planId);
      await flushPromises();
      const rows = page.findAll(`#course-plan-panel a[href="/courses/${code}"]`);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.get("h4").text()).toBe(name);
        expect(badgeContent(row)).toEqual(directoryBadges);
      }
      const heading = coursePage.get("header.course-heading");
      expect(heading.get("h1").text()).toBe(name);
      expect(badgeContent(heading)).toEqual(directoryBadges);
      if (!labels.length) {
        for (const node of [card, ...rows, heading]) expect(node.find(".course-name-line").exists()).toBe(false);
      }
      expect(directoryBadges.map((badge) => badge.title)).toEqual(labels.map((label) => fixtureHint(code, label) ?? undefined));
      // Plan evidence describes this plan, never an additional badge on its courses.
      expect(page.get(".selected-plan-heading [title]").attributes("title")).toContain("推断");
      expect(coursePage.get('td[data-label="专业"]').attributes("title")).toContain("推断");
    } finally { page.unmount(); coursePage.unmount(); }
  });
});
