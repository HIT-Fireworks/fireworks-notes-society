import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredCourseAttributes, courseAttributeLabels } from "../.vitepress/theme/course-attributes.ts";

const plans = [{ programType: "辅修" }, { programType: "本" }, { programType: "" }];
const minor = { planIndex: 0, sourceSection: "curriculum-main" };
const ordinary = { planIndex: 1, sourceSection: "execution-main" };
const joint = { planIndex: 1, sourceSection: "execution-double-degree-minor" };
const unknown = { planIndex: 2 };

test("辅修专用须有全量正证据；合并来源区域不能被说成仅辅修", () => {
  assert.deepEqual(courseAttributeLabels([minor, minor], plans), ["仅辅修"]);
  assert.deepEqual(courseAttributeLabels([ordinary, minor], plans), ["普通与辅修共用"]);
  assert.deepEqual(courseAttributeLabels([minor, unknown], plans), ["含辅修安排"]);
  assert.deepEqual(courseAttributeLabels([joint], plans), ["含双学位/辅修安排"]);
  assert.deepEqual(courseAttributeLabels([joint, ordinary], plans), ["普通与双学位/辅修共用"]);
  assert.equal(courseAttributeLabels([ordinary, unknown], plans), undefined);
  assert.equal(courseAttributeLabels([], plans), undefined);
});

test("显式属性按完整码和数组次序解析，自动属性在前，重复和无效项不占位", () => {
  const rows = configuredCourseAttributes({ schemaVersion: 1, byCourseCode: {
    COURSE: [" 实验 ", "仅辅修", "", null, "实验", false, "研讨"], COURSEF: "不是数组", EMPTY: ["  "],
  } });
  assert.deepEqual(courseAttributeLabels([minor], plans, rows.get("COURSE")), ["仅辅修", "实验", "研讨"]);
  assert.equal(courseAttributeLabels([ordinary], plans, rows.get("COURSEF")), undefined);
  assert.equal(courseAttributeLabels([], plans, rows.get("EMPTY")), undefined);
  assert.equal(rows.get("course"), undefined);
  assert.deepEqual(courseAttributeLabels([], plans, ["研讨"]), ["研讨"]);
});

test("旧版或无效的配置不显示错误标签，也不遮掉已证实的培养属性", () => {
  for (const config of [undefined, null, [], { schemaVersion: 2, byCourseCode: { C: ["错版"] } }, { schemaVersion: 1, byCourseCode: null }]) {
    const labels = configuredCourseAttributes(config).get("C");
    assert.equal(courseAttributeLabels([ordinary], plans, labels), undefined);
    assert.deepEqual(courseAttributeLabels([minor], plans, labels), ["仅辅修"]);
  }
});
