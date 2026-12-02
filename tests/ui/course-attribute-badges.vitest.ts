import { mount, flushPromises } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import CourseDetail from "../../.vitepress/theme/components/CourseDetail.vue";
import CourseExplorer from "../../.vitepress/theme/components/CourseExplorer.vue";
import CourseNameLine from "../../.vitepress/theme/components/CourseNameLine.vue";
import { buildCourseCatalog, getCourseDetailPage } from "../../.vitepress/theme/course-catalog";
import { buildCourseCatalogDelivery } from "../../.vitepress/theme/course-catalog-delivery";
import { installPrimeVue } from "../../.vitepress/theme/primevue";

const minorCode = "OPTICS", ordinaryCode = "OPTICSF";
const semester = "第一学年秋季";
const model = buildCourseCatalog({
  curriculum_plans: [
    { plan_id: "a", major_name: "甲专业", program_type: "辅修" },
    { plan_id: "b", major_name: "乙专业", program_type: "本" },
  ].map((plan) => ({ ...plan, plan_version: "2022版", school_name: "物理学院", department_code: "32" })),
  curriculum_records: [[minorCode, "a"], [ordinaryCode, "b"]].map(([course_code, source_plan]) => ({
    course_code, source_plan, course_name: "光学", source_section: "curriculum-main", record_id: course_code,
    recommended_year_semester: semester,
  })),
  course_descriptors: [], repositories: [],
}, { schemaVersion: 1, byCourseCode: { [minorCode]: ["研讨", "研讨"] } });
const delivery = buildCourseCatalogDelivery(model.index);
const detail = { plans: model.detailPlans, courses: Object.fromEntries(model.details) };
const global = { plugins: [installPrimeVue] };
const explorer = () => mount(CourseExplorer, { props: { catalog: delivery.directory }, global });

afterEach(() => vi.restoreAllMocks());

describe("课程属性与教务课名分开呈现", () => {
  it("旧目录里的长文案不渲染也不截断，说明只在标题提示里", async () => {
    const line = mount(CourseNameLine, {
      props: { labels: ["普通与双学位/辅修共用", "共用", "必修", "共用"] },
      slots: { default: "<h1>光学(双语)</h1>" },
    });
    try {
      expect(line.findAll(".course-attribute").map((b) => b.text())).toEqual(["共用", "必修"]);
      expect(line.get(".course-attribute").attributes("title")).toContain("合设栏目");
      expect(line.text()).not.toContain("合设栏目");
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
      expect(minor.findAll(".course-attribute").map((badge) => badge.text())).toEqual(["仅辅修", "研讨"]);
      expect(ordinary.find(".course-name-line").exists()).toBe(false);
      expect(ordinary.find(".course-attribute").exists()).toBe(false);
      await input.setValue("仅辅修");
      expect(page.find(".course-card").exists()).toBe(false);
      await input.setValue(ordinaryCode);
      expect(page.get(".course-card").attributes("href")).toBe(`/courses/${ordinaryCode}`);
    } finally { page.unmount(); }
  });

  it("真实的计划选择和详情标题使用与目录相同的多个标签和原始标题", async () => {
    const page = explorer();
    const coursePage = mount(CourseDetail, { props: getCourseDetailPage(minorCode, detail), global });
    try {
      const directoryBadges = page.get(`a[href="/courses/${minorCode}"]`).findAll(".course-attribute").map((badge) => badge.text());
      expect(directoryBadges).toEqual(["仅辅修", "研讨"]);
      const bundle = delivery.files.get(delivery.directory.planFiles.a);
      vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(bundle)));
      await page.get("#course-mode-plan").trigger("click");
      const controls = page.findAllComponents({ name: "Select" });
      const choose = async (label: string, value: string) => {
        const control = controls.find((item) => item.props("ariaLabel") === label);
        expect(control).toBeDefined();
        control!.vm.$emit("update:modelValue", value);
        await nextTick();
      };
      await choose("计划培养学院", "32\0物理学院");
      await choose("专业", "a");
      await flushPromises();
      const row = page.get(`#course-plan-panel a[href="/courses/${minorCode}"]`);
      expect(row.get("h4").text()).toBe("光学");
      expect(row.findAll(".course-attribute").map((badge) => badge.text())).toEqual(directoryBadges);
      expect(coursePage.get("h1").text()).toBe("光学");
      expect(coursePage.get("header.course-heading").findAll(".course-attribute").map((badge) => badge.text())).toEqual(directoryBadges);
    } finally { page.unmount(); coursePage.unmount(); }
  });
});
