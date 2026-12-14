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
const trackSamples: Record<string, { status: string; value: string[] | null }> = {
  physics: { status: "confirmed", value: ["elite"] },
  "physics-minor": { status: "inferred", value: ["elite"] },
  "chemistry-coop": { status: "confirmed", value: ["strong_foundation"] },
  trade: { status: "conflicted", value: ["strong_foundation"] },
  both: { status: "confirmed", value: ["strong_foundation", "elite", "elite", "other"] },
  other: { status: "confirmed", value: ["other"] },
  missing: { status: "confirmed", value: null },
};
const model = buildCourseCatalog({
  classification: { schema_version: 1, input_digest: "a".repeat(64), ruleset_digest: "b".repeat(64), generator_version: "synthetic-v1", taxonomy_version: "synthetic-v1", gate: { status: "pass", reasons: [], approval_refs: [] } },
  curriculum_plans: [
    { plan_id: "physics-minor", major_name: "应用物理学", program_type: "辅修", school_name: "物理学院", department_code: "32" },
    { plan_id: "physics", major_name: "应用物理学", program_type: "本", school_name: "物理学院", department_code: "32" },
    { plan_id: "chemistry-coop", major_name: "化学(中外合作)", program_type: "本", school_name: "化工与化学学院", department_code: "25" },
    { plan_id: "trade", major_name: "国际经济与贸易", program_type: "本", school_name: "经济与管理学院", department_code: "07" },
    { plan_id: "both", source_kind: "execution", entry_cohort: "2026", school_name: "学院甲", major_name: "试验班" },
    ...["other", "missing", "unknown"].map((plan_id) => ({
      plan_id, source_kind: "execution", entry_cohort: "2025", school_name: "学院乙", major_name: "英才强基班",
    })),
  ].map((plan) => ({ ...plan, plan_version: "2022版", plan_traits: {
    program_kind: { ...unknownTrait, status: "inferred", value: "synthetic-program", rule_id: "fixture", evidence_refs: [plan.plan_id] },
    degree_path: unknownTrait, cooperation: unknownTrait, student_population: unknownTrait,
    special_tracks: trackSamples[plan.plan_id] ?? unknownTrait, teaching_languages: unknownTrait, contexts: [], organization_context: {},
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
type Explorer = ReturnType<typeof explorer>;
const control = (page: Explorer, label: string) =>
  page.findAllComponents({ name: "Select" }).find((item) => item.props("ariaLabel") === label)!;
async function choose(page: Explorer, label: string, value: string | null) {
  control(page, label).vm.$emit("update:modelValue", value);
  await nextTick();
}
const trackButton = (page: Explorer, label: string) =>
  page.findAll(".plan-filters button").find((button) => button.text().startsWith(label))!;
function servePlans() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => new Response(JSON.stringify(delivery.files.get(String(url)))));
}
const badgeContent = (node: Pick<DOMWrapper<Element>, "findAll">) => node.findAll(".course-attribute").map((badge) => ({
  label: badge.text(), title: badge.attributes("title"),
}));

afterEach(() => vi.restoreAllMocks());

it("普通检索不拉取标题；弱建议单列、来源可追溯、仅链接纯课号且过时结果不回填", async () => {
  const pending = Promise.withResolvers<Response>();
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => pending.promise);
  const catalog = {
    ...delivery.directory,
    courses: delivery.directory.courses.map(c => c.code === ordinaryCode
      ? { ...c, repoId: "EXAMPLE", hasMaterial: true, fileCount: 1 } : c),
    materialTitleFile: `/course-titles/${"a".repeat(64)}.json`,
  };
  const page = mount(CourseExplorer, { props: { catalog }, global });
  try {
    const input = page.get('input[aria-label="搜索课程名称或代码"]');
    await input.setValue(ordinaryCode);
    expect(page.get(".course-card").attributes("href")).toBe(`/courses/${ordinaryCode}`);
    expect(fetch).not.toHaveBeenCalled();
    await input.setValue("线代");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await input.setValue("量子土豆烤箱");
    pending.resolve(new Response(JSON.stringify([[ordinaryCode, "EXAMPLE", "b".repeat(40), ["笔记/线性代数/讲义.pdf"]]])));
    await flushPromises();
    expect(page.find(".title-clue").exists()).toBe(false);
    await input.setValue("线代");
    await vi.waitFor(() => expect(page.find(".title-clue").exists()).toBe(true));
    expect(page.find(".course-card").exists()).toBe(false);
    expect(page.get(".title-clues").text()).toContain("不代表课程同义");
    expect(page.get(".title-clue").text()).toContain("笔记/线性代数/讲义.pdf");
    expect(page.get(".title-clue").text()).toContain("来源：GitHub");
    expect(page.get(".title-clue").attributes("href")).toBe(`/courses/${ordinaryCode}`);
    await choose(page, "资料状态", "missing");
    await flushPromises();
    expect(page.find(".title-clue").exists()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally { page.unmount(); }
});

describe("待资源课程与校历日程", () => {
  it("无仓同名课按完整课号打开，披露教学计划但不挂载资料树或提供仓库链接", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const page = explorer();
    const detailPage = mount(CourseDetail, { props: getCourseDetailPage(ordinaryCode, detail), global });
    try {
      await page.get('input[aria-label="搜索课程名称或代码"]').setValue(ordinaryCode);
      const card = page.get(`#course-search-panel a[href="/courses/${ordinaryCode}"]`);
      expect(card.get("h2").text()).toBe("光学");
      expect(card.text()).toContain("暂无资料");
      expect(detailPage.get(".course-breadcrumb").text()).toContain(ordinaryCode);
      expect(detailPage.get(".resources-section").text()).toContain("暂无资料");
      expect(detailPage.find("[data-resource-root], .repository-coverage").exists()).toBe(false);
      const issue = new URL(detailPage.get(".contribute").attributes("href")!);
      expect(issue.pathname).toBe("/HIT-Fireworks/fireworks-notes-society/issues/new");
      expect(issue.searchParams.get("body")).toContain(`课号：${ordinaryCode}`);
      expect(issue.searchParams.get("body")).toContain("课名：光学");
      expect(issue.searchParams.get("body")).not.toContain("目标资料仓");
      expect(detailPage.get(".course-breadcrumb a").attributes("href")).toBe("/courses/");
      expect(detailPage.get(".course-disclosure").text()).toContain("应用物理学");
      expect(fetch).not.toHaveBeenCalled();
    } finally { detailPage.unmount(); page.unmount(); }
  });

  it("日程独立于课程数和链接；只有日程的学期可见，切换计划后不残留", async () => {
    const otherTerm = "第一学年春季";
    const scoped = buildCourseCatalogDelivery({
      ...model.index,
      plans: model.index.plans.map((plan) => plan.id === "physics"
        ? { ...plan, terms: [semester, otherTerm] } : plan),
      calendar: [
        { id: "exam", planId: "physics", name: "考试周", term: semester },
        { id: "break", planId: "physics", name: "机动周", term: otherTerm },
      ],
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => new Response(JSON.stringify(scoped.files.get(String(url)))));
    const page = mount(CourseExplorer, { props: { catalog: scoped.directory }, global });
    try {
      await page.get("#course-mode-plan").trigger("click");
      await choose(page, "计划来源", "curriculum");
      await choose(page, "计划培养学院", "32\0物理学院");
      await choose(page, "专业", "physics");
      await flushPromises();
      const panel = page.get("#course-plan-panel");
      expect(panel.get(".term-group header").text()).toContain("4 条课程安排");
      expect(panel.get(".plan-calendar").text()).toContain("考试周");
      expect(panel.get(`a[href="/courses/${ordinaryCode}"]`).text()).toContain("暂无资料");
      expect(panel.findAll("a").some((a) => a.text().includes("考试周"))).toBe(false);
      await choose(page, "显示学期", otherTerm);
      expect(panel.get(".plan-calendar").text()).toContain("机动周");
      expect(panel.find(".course-grid, a").exists()).toBe(false);
      expect(panel.text()).not.toContain("考试周");
      await choose(page, "专业", "physics-minor");
      await flushPromises();
      expect(panel.find(".plan-calendar").exists()).toBe(false);
      expect(panel.get(".course-card .course-code").text()).toBe(minorCode);
    } finally { page.unmount(); }
  });
});

describe("专项计划按当前来源和版本或年级筛选", () => {
  it("只列出已确认的计划，可直达专业；切换方向清除失效的学院、计划与学期", async () => {
    const page = explorer();
    servePlans();
    try {
      await page.get("#course-mode-plan").trigger("click");
      await choose(page, "计划来源", "curriculum");
      await trackButton(page, "英才").trigger("click");
      expect(page.findAll(".plan-result .plan-track").map((badge) => badge.text())).toEqual(["英才"]);
      expect(control(page, "计划培养学院").props("options")).toEqual([{ value: "32\0物理学院", label: "物理学院 · 32" }]);
      await page.get(".plan-result").trigger("click");
      await flushPromises();
      expect(control(page, "专业").props("modelValue")).toBe("physics");
      expect(page.get(".selected-plan-heading .plan-track").text()).toBe("英才");
      await choose(page, "显示学期", semester);
      const shared = `#course-plan-panel a[href="/courses/${sharedCode}"]`;
      expect(page.get(shared).get(".course-code").text()).toBe(sharedCode);
      await trackButton(page, "强基").trigger("click");
      expect(page.find(shared).exists()).toBe(false);
      expect(page.find(".selected-plan-heading").exists()).toBe(false);
      expect(page.findAll(".plan-result").map((row) => row.get(".plan-track").text())).toEqual(["强基"]);
      expect(control(page, "专业").props("disabled")).toBe(true);
      await page.get(".plan-result").trigger("click");
      await flushPromises();
      expect(control(page, "显示学期").props("modelValue")).toBe("all");
      expect(page.get(shared).get("h4").text()).toBe("军事理论");
      expect(page.get(".selected-plan-heading .plan-track").text()).toBe("强基");
      await trackButton(page, "清除筛选").trigger("click");
      expect(control(page, "计划培养学院").props("options")).toHaveLength(3);
      expect(page.get(".selected-plan-heading .plan-track").text()).toBe("强基");
      await page.get("#course-mode-search").trigger("click");
      await page.get('input[aria-label="搜索课程名称或代码"]').setValue("强基");
      expect(page.find("#course-search-panel .course-card").exists()).toBe(false);
    } finally { page.unmount(); }
  });

  it("保留跨来源筛选，空计划可选；年级无匹配时可以恢复，不按名称或其他方向猜测", async () => {
    const page = explorer();
    servePlans();
    try {
      await page.get("#course-mode-plan").trigger("click");
      expect(control(page, "计划来源").props("modelValue")).toBe("execution");
      await choose(page, "计划来源", "curriculum");
      await trackButton(page, "英才").trigger("click");
      await choose(page, "计划来源", "execution");
      expect(page.get(".plan-result").text()).toContain("试验班");
      expect(page.findAll(".plan-result .plan-track").map((badge) => badge.text())).toEqual(["英才", "强基"]);
      await page.get(".plan-result").trigger("click");
      await flushPromises();
      expect(page.get(".selected-plan-heading h2").text()).toBe("试验班");
      expect(page.get("p.plan-note").text()).toContain("尚未返回课程安排");
      expect(control(page, "显示学期").props("disabled")).toBe(true);
      await choose(page, "入学年级", "2025");
      expect(page.find(".selected-plan-heading").exists()).toBe(false);
      expect(page.get("#course-plan-panel .empty-state").text()).toContain("没有符合条件的英才计划");
      await page.get("#course-plan-panel .empty-state button").trigger("click");
      expect(control(page, "入学年级").props("modelValue")).toBe("2026");
      expect(page.get(".plan-result").text()).toContain("试验班");
      await choose(page, "入学年级", "2025");
      expect(control(page, "计划培养学院").props("disabled")).toBe(true);
      await trackButton(page, "强基").trigger("click");
      expect(page.get("#course-plan-panel .empty-state").text()).toContain("没有符合条件的强基计划");
      await trackButton(page, "强基").trigger("click");
      expect(control(page, "计划培养学院").props("disabled")).toBe(false);
      await choose(page, "计划培养学院", "\0学院乙");
      await choose(page, "专业", "other");
      await flushPromises();
      expect(page.get(".selected-plan-heading h2").text()).toBe("英才强基班");
      expect(page.find(".selected-plan-heading .plan-track").exists()).toBe(false);
      await choose(page, "计划来源", "curriculum");
      expect(page.find(".selected-plan-heading").exists()).toBe(false);
      expect(control(page, "方案版本").props("modelValue")).toBe("2022版");
    } finally { page.unmount(); }
  });
});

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
      servePlans();
      await page.get("#course-mode-plan").trigger("click");
      await choose(page, "计划来源", "curriculum");
      const plan = model.index.plans.find((item) => item.id === planId)!;
      await choose(page, "计划培养学院", `${plan.departmentCode}\0${plan.school}`);
      await choose(page, "专业", planId);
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
      for (const node of [card, ...rows, coursePage]) {
        expect(node.find(".plan-track").exists()).toBe(false);
        expect(node.text()).not.toMatch(/英才|强基/);
      }
      const planLabels = page.findAll(".selected-plan-heading .plan-track").map((badge) => badge.text());
      expect(planLabels).toEqual(planId === "physics" ? ["英才"] : planId === "chemistry-coop" ? ["强基"] : []);
      expect(page.get(".selected-plan-heading [title]").attributes("title")).toContain("推断");
      expect(coursePage.get('td[data-label="专业"]').attributes("title")).toContain("推断");
    } finally { page.unmount(); coursePage.unmount(); }
  });
});
