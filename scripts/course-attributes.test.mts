import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { configuredCourseAttributes, courseAttributeLabels } from "../.vitepress/theme/course-attributes.ts";

const plans = [{ programType: "辅修" }, { programType: "本" }, { programType: "" }];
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
