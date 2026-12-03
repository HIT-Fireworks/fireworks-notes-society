import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { configuredCourseAttributes, courseAttributeLabels } from "../.vitepress/theme/course-attributes.ts";

const plans = [{ programType: "辅修", majorName: "物理学" }, { programType: "本", majorName: "物理学" }, { programType: "", majorName: "" }];
const minor = { planIndex: 0, sourceSection: "curriculum-main" };
const ordinary = { planIndex: 1, sourceSection: "execution-main" };
const joint = { planIndex: 1, sourceSection: "execution-double-degree-minor" };
const unknown = { planIndex: 2 };

test("辅修专用须有全量正证据；合并来源区域不能被说成仅辅修", () => {
  assert.deepEqual(courseAttributeLabels([minor, minor], plans), ["仅辅修"]);
  assert.deepEqual(courseAttributeLabels([ordinary, minor], plans), ["主辅共用"]);
  assert.deepEqual(courseAttributeLabels([minor, unknown], plans), ["含辅修"]);
  assert.deepEqual(courseAttributeLabels([joint], plans), ["合设栏目"]);
  assert.deepEqual(courseAttributeLabels([unknown, joint], plans), ["合设栏目"]);
  assert.deepEqual(courseAttributeLabels([joint, ordinary], plans), ["共用"]);
  assert.deepEqual(courseAttributeLabels([joint, minor], plans), ["含辅修"]);
  assert.deepEqual(courseAttributeLabels([unknown, minor, ordinary], plans), ["主辅共用"]);
  assert.equal(courseAttributeLabels([ordinary, unknown], plans), undefined);
  assert.equal(courseAttributeLabels([], plans), undefined);
});

const cooperativeNames = [
  "大数据管理与应用（中外合作）", "电气工程及其自动化(中外合作)", "工业设计（合作办学）",
  "化学（中外合作）", "环境生态工程（鲍曼合作办学）", "建筑学（合作办学）",
  "生物技术（中外合作）", "数学与应用数学（中外合作）", "数字媒体艺术（合作办学）",
  "应用物理学（中外合作）", "智慧建筑与建造（中外合作）",
];

test("中外合作仅接受核实的完整方案名，十一种项目及两种括号均可识别", () => {
  for (const name of cooperativeNames) {
    for (const majorName of [name.replaceAll("（", "(").replaceAll("）", ")"), name.replaceAll("(", "（").replaceAll(")", "）")]) {
      assert.deepEqual(courseAttributeLabels([{ planIndex: 0 }], [{ majorName, programType: "本" }]), ["中外合作"], majorName);
    }
  }
  const cooperativePlans = cooperativeNames.map((majorName) => ({ majorName, programType: "本" }));
  assert.deepEqual(courseAttributeLabels(cooperativePlans.map((_, planIndex) => ({ planIndex })), cooperativePlans), ["中外合作"]);
});

test("普通涉外专业、派出交流、未知项目、空证据和普通合作共用均不得标为中外合作", () => {
  const cooperative = { majorName: "化学(中外合作)", programType: "本" };
  for (const majorName of ["国际经济与贸易", "国际组织与全球治理", "国际传播", "俄语", "英语", "国际寒期学校", "飞行器动力工程（莫航联培班）", "尖班（英才）-英国计划", "中外合作", "鲍曼", "圣彼得堡", "阿斯顿", "中俄", "新专业（中外合作）", ""]) {
    const mixedPlans = [cooperative, { majorName, programType: "本" }];
    assert.equal(courseAttributeLabels([{ planIndex: 1 }], mixedPlans), undefined, majorName);
    for (const order of [[0, 1], [1, 0]]) {
      assert.equal(courseAttributeLabels(order.map((planIndex) => ({ planIndex })), mixedPlans), undefined, majorName);
    }
  }
  assert.equal(courseAttributeLabels([], [cooperative]), undefined);
  assert.equal(courseAttributeLabels([{ planIndex: 0 }, { planIndex: 1 }], [cooperative]), undefined);
  assert.deepEqual(courseAttributeLabels([{ planIndex: 0 }], [cooperative, plans[1]]), ["中外合作"]);
});

test("中外合作在已有用途之后、配置之前去重，人工配置不能绕过全量证据", () => {
  const cooperative = [{ majorName: "化学(中外合作)", programType: "辅修" }];
  assert.deepEqual(courseAttributeLabels([{ planIndex: 0 }], cooperative, ["必修", "中外合作", "仅辅修"]), ["仅辅修", "中外合作", "必修"]);
  assert.equal(courseAttributeLabels([ordinary], plans, ["中外合作"]), undefined);
  assert.deepEqual(courseAttributeLabels([minor, ordinary], plans, ["中外合作", "必修"]), ["主辅共用", "必修"]);
  assert.equal(courseAttributeLabels([], cooperative, ["中外合作"]), undefined);
});

test("显式属性按完整码和数组次序解析，自动属性在前，重复和无效项不占位", () => {
  const issues: string[] = [];
  const rows = configuredCourseAttributes({ schemaVersion: 1, byCourseCode: {
    COURSE: [" 实验 ", "仅辅修", "", null, "实验", false, "一句很长的说明", "课", "研讨", "专业必修", "双/辅", "双…辅", "甲 乙", "A类"],
    COURSEF: "不是数组", EMPTY: ["  "],
  } }, (message) => issues.push(message));
  for (const i of [2, 3, 5, 6, 7, 10, 11, 12, 13]) {
    assert.ok(issues.some((issue) => issue.includes(`byCourseCode["COURSE"][${i}]`) && issue.includes("2–4 个汉字")));
  }
  assert.ok(issues.some((issue) => issue.includes('byCourseCode["COURSEF"]') && issue.includes("数组")));
  assert.deepEqual(courseAttributeLabels([minor], plans, rows.get("COURSE")), ["仅辅修", "实验", "研讨", "专业必修"]);
  assert.equal(courseAttributeLabels([ordinary], plans, rows.get("COURSEF")), undefined);
  assert.equal(courseAttributeLabels([], plans, rows.get("EMPTY")), undefined);
  assert.equal(rows.get("course"), undefined);
  assert.deepEqual(courseAttributeLabels([], plans, ["研讨"]), ["研讨"]);
});

test("旧版或无效的配置不显示错误标签，也不遮掉已证实的培养属性", () => {
  for (const config of [undefined, null, [], { schemaVersion: 2, byCourseCode: { C: ["错版"] } }, { schemaVersion: 1, byCourseCode: null }]) {
    const labels = configuredCourseAttributes(config, () => {}).get("C");
    assert.equal(courseAttributeLabels([ordinary], plans, labels), undefined);
    assert.deepEqual(courseAttributeLabels([minor], plans, labels), ["仅辅修"]);
  }
});

test("已提交的按码配置均可用，不允许通过静默丢弃长名来过检", () => {
  const config = JSON.parse(readFileSync(new URL("../config/course-attributes.v1.json", import.meta.url), "utf8"));
  const issues: string[] = [];
  configuredCourseAttributes(config, (message) => issues.push(message));
  assert.deepEqual(issues, [], issues.join("\n"));
});
