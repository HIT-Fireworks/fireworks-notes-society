import { describe, expect, test } from "bun:test";
import { createSearchEngine, type SearchCourse } from "../.vitepress/theme/search/search-engine.ts";

const course = (code: string, name: string, extra: Partial<SearchCourse> = {}): SearchCourse => ({ code, name, hasMaterial: false, ...extra });
const codes = (rows: readonly SearchCourse[]) => rows.map(row => row.code);

describe("relevance and general recall", () => {
  test("full code beats an identical name and is case/width/space insensitive", () => {
    const engine = createSearchEngine([course("N001", "AA001"), course("AA001", "高等数学")]);
    expect(engine.search(" ａａ００１ ")[0].code).toBe("AA001");
    expect(engine.searchDetailed("AA001")[0].reason).toContain("课号");
  });
  test("leading zero identity is not collapsed", () => {
    const engine = createSearchEngine([course("001", "甲课程"), course("1", "乙课程")]);
    expect(codes(engine.search("", {}))).toEqual(["001", "1"]);
    expect(engine.search("001")[0].code).toBe("001");
  });
  test("exact name outranks a longer containing name", () => {
    const engine = createSearchEngine([course("A", "计算机系统原理"), course("B", "计算机")]);
    expect(engine.search("计算机")[0].code).toBe("B");
    expect(engine.searchDetailed("计算机")[0].tier).toBe("exact-name");
  });
  test("aliases are data, not a handwritten engine dictionary", () => {
    const engine = createSearchEngine([course("A", "任意课程名称", { aliases: ["用户提供别名"] })]);
    expect(codes(engine.search("用户提供别名"))).toEqual(["A"]);
  });
  test("continuous substring and separated tokens both work", () => {
    const engine = createSearchEngine([course("A", "计算物理基础")]);
    expect(codes(engine.search("物理"))).toEqual(["A"]);
    expect(codes(engine.search("物理 计算"))).toEqual(["A"]);
    expect(engine.searchDetailed("物理 计算")[0].reason).toContain("分词");
  });
  test("bigram finds an inserted connector without a phrase table", () => {
    const engine = createSearchEngine([course("A", "数据结构与算法")]);
    const hit = engine.searchDetailed("数据结构算法")[0];
    expect(hit.course.code).toBe("A");
    expect(hit.reason).toContain("bigram");
  });
  test("ordered Chinese subsequence supports an unlisted abbreviation", () => {
    const engine = createSearchEngine([course("A", "线性代数")]);
    const hit = engine.searchDetailed("线代")[0];
    expect(hit.course.code).toBe("A");
    expect(hit.tier).toBe("subsequence");
  });
  test("generic full pinyin and initials", () => {
    const engine = createSearchEngine([course("A", "高等数学"), course("B", "线性代数")]);
    expect(engine.search("gaodengshuxue")[0].code).toBe("A");
    expect(engine.search("gdsx")[0].code).toBe("A");
    expect(engine.search("xxds")[0].code).toBe("B");
    expect(engine.searchDetailed("gaodengshuxue")[0].tier).toBe("pinyin");
  });
  test("contextual polyphones and umlaut spellings use the general library", () => {
    const engine = createSearchEngine([course("A", "重庆城市规划"), course("B", "法律")]);
    expect(engine.search("chongqingchengshiguihua")[0].code).toBe("A");
    expect(engine.search("falv")[0].code).toBe("B");
    expect(engine.search("falǜ")[0].code).toBe("B");
  });
  test("pinyin retains a course-name number", () => {
    const engine = createSearchEngine([course("A", "大学英语（1）"), course("B", "大学英语（2）")]);
    expect(engine.search("daxueyingyu1")[0].code).toBe("A");
  });
  test("bounded edit distance explains a real one-character typo", () => {
    const engine = createSearchEngine([course("A", "计算机"), course("B", "哲学史")]);
    const hit = engine.searchDetailed("计处机")[0];
    expect(hit.course.code).toBe("A");
    expect(hit.tier).toBe("fuzzy");
    expect(hit.editDistance).toBe(1);
  });
  test("unrelated input cannot turn into an arbitrary fuzzy hit", () => {
    const engine = createSearchEngine([course("A", "计算机"), course("B", "哲学史")]);
    expect(engine.search("zznohit987")).toEqual([]);
    expect(engine.search("天文地理化生史")).toEqual([]);
  });
  test("a long exact name is searchable without unbounded fuzzy work", () => {
    const name = "通用名称".repeat(30);
    const engine = createSearchEngine([course("A", name)]);
    expect(engine.search(name)[0].code).toBe("A");
  });
  test("a real version suffix does not hide a one-character prefix typo", () => {
    const engine = createSearchEngine([course("22CC15003", "大学化学C"), course("N", "大学文学C")]);
    const hit = engine.searchDetailed("大学画学")[0];
    expect(hit.course.code).toBe("22CC15003");
    expect(hit.tier).toBe("fuzzy");
    expect(hit.editDistance).toBe(1);
    expect(hit.reason).toContain("前缀");
    expect(hit.reason).toContain("读音一致");
    expect(engine.search("大学化化学")[0].code).toBe("22CC15003");
  });
  test("infix tolerance is bounded and preserves the actual displayed title", () => {
    const item = course("A", "测试前缀·大学化学C（测试班）");
    const hit = createSearchEngine([item]).searchDetailed("大学画学")[0];
    expect(hit.course).toBe(item);
    expect(hit.matchedText).toBe(item.name);
    expect(hit.reason).toContain("子串");
    expect(hit.editDistance).toBe(1);
  });
  test("English fragments share case and width normalization without a translation table", () => {
    const item = course("A", "Data Structures（2026 A）");
    const engine = createSearchEngine([item]);
    expect(engine.search("ＳＴＲＦＣＴ")[0]).toBe(item);
    expect(engine.searchDetailed("STRFCT")[0].tier).toBe("fuzzy");
  });
  test("repeated characters consume the edit bound rather than being silently discarded", () => {
    const engine = createSearchEngine([course("A", "计算机系统原理（测试班）")]);
    expect(engine.searchDetailed("计算鸡系同原理")[0].editDistance).toBe(2);
    expect(engine.search("计算鸡系同愿理")).toEqual([]);
    expect(engine.search("计算计计计计计计计计计计计")).toEqual([]);
  });
  test("two-character Chinese queries do not invent typo or homophone synonyms", () => {
    const engine = createSearchEngine([course("A", "代数与几何B"), course("B", "现代化设计")]);
    expect(engine.search("线代")).toEqual([]);
    expect(engine.search("线带")).toEqual([]);
  });
  test("astral characters count as one character in bounded prefix matching", () => {
    const engine = createSearchEngine([course("A", "𠀀计算机（测试班）")]);
    const hit = engine.searchDetailed("𠀀计处机")[0];
    expect(hit.course.code).toBe("A");
    expect(hit.editDistance).toBe(1);
  });
});

describe("same-context filters and credit order", () => {
  const mixed = course("M", "公共基础课", {
    offeringColleges: ["甲学院", "乙学院"], schools: ["第一学院", "第二学院"], terms: ["第一学年春季", "第二学年春季"],
    contexts: [
      { offeringCollege: "甲学院", school: "第一学院", term: "第一学年春季", courseNature: "必修", assessmentMethod: "考试", credit: 2 },
      { offeringCollege: "乙学院", school: "第二学院", term: "第二学年春季", courseNature: "选修", assessmentMethod: "考查", credit: 4 },
    ],
  });
  test("all six filters must hold in one actual occurrence", () => {
    const engine = createSearchEngine([mixed]);
    expect(engine.search("", { offeringCollege: "甲学院", school: "第一学院", term: "第一学年春季", courseNature: "必修", assessmentMethod: "考试", credit: 2 })).toEqual([mixed]);
    expect(engine.search("", { offeringCollege: "甲学院", credit: 4 })).toEqual([]);
    expect(engine.search("", { courseNature: "必修", assessmentMethod: "考查" })).toEqual([]);
    expect(engine.search("", { school: "第一学院", term: "第二学年春季" })).toEqual([]);
  });
  test("an aggregate single filter works but aggregates cannot invent correlation", () => {
    const plain = course("P", "普通课程", { offeringColleges: ["甲学院"], terms: ["春季"] });
    const engine = createSearchEngine([plain]);
    expect(engine.search("", { offeringCollege: "甲学院" })).toEqual([plain]);
    expect(engine.search("", { offeringCollege: "甲学院", term: "春季" })).toEqual([]);
    expect(engine.search("", { courseNature: "必修" })).toEqual([]);
  });
  test("credit sorting uses the eligible context, not another occurrence", () => {
    const middle = course("N", "另一基础课", { contexts: [{ offeringCollege: "甲学院", credit: 3 }] });
    const engine = createSearchEngine([mixed, middle]);
    expect(codes(engine.search("", { offeringCollege: "甲学院", sort: "credit-desc" }))).toEqual(["N", "M"]);
    expect(engine.searchDetailed("", { offeringCollege: "甲学院", sort: "credit-desc" })[1].effectiveCredit).toBe(2);
  });
  test("ascending minimum and descending maximum, unknown credits last", () => {
    const unknown = course("U", "未知学分");
    const three = course("T", "三学分", { contexts: [{ credit: 3 }] });
    const zero = course("Z", "零学分", { contexts: [{ credit: 0 }] });
    const engine = createSearchEngine([unknown, three, mixed, zero]);
    expect(codes(engine.search("", { sort: "credit-asc" }))).toEqual(["Z", "M", "T", "U"]);
    expect(codes(engine.search("", { sort: "credit-desc" }))).toEqual(["M", "T", "Z", "U"]);
    expect(codes(engine.search("", { credit: 0 }))).toEqual(["Z"]);
  });
});

describe("catalogue integration, duplicate identity and immutable inputs", () => {
  test("pending resources remains searchable and openable by its plain code", () => {
    const pending = course("CAT-NEW", "目录新课程", { resourceStatus: "pending_resources" });
    const material = course("CAT-OLD", "目录旧课程", { hasMaterial: true, repoId: "existing" });
    const engine = createSearchEngine([pending, material]);
    expect(engine.search("目录新课程")[0]).toBe(pending);
    expect(engine.search("CAT-NEW")[0].repoId).toBeUndefined();
    expect(codes(engine.search("", { material: "missing" }))).toEqual(["CAT-NEW"]);
    expect(codes(engine.search("", { material: "available" }))).toEqual(["CAT-OLD"]);
  });
  test("empty query keeps material first and stable catalogue order", () => {
    const a = course("A", "甲课程"), b = course("B", "乙课程", { hasMaterial: true }), c = course("C", "丙课程");
    expect(codes(createSearchEngine([a, b, c]).search(""))).toEqual(["B", "A", "C"]);
  });
  test("same-code entries deduplicate after context matching without crossing occurrences", () => {
    const a = course("SAME", "同课", { contexts: [{ school: "甲", credit: 1 }] });
    const b = course("SAME", "同课别称", { contexts: [{ school: "乙", credit: 4 }] });
    const engine = createSearchEngine([a, b]);
    expect(engine.search("", { school: "乙", credit: 4 })).toEqual([b]);
    expect(engine.search("", { school: "甲", credit: 4 })).toEqual([]);
    expect(engine.search("同课")).toEqual([a]);
  });
  test("input objects, context arrays and aliases are never mutated", () => {
    const item = Object.freeze({ code: "F", name: "冻结课程", hasMaterial: false, aliases: Object.freeze(["不可变别名"]), contexts: Object.freeze([Object.freeze({ credit: 2 })]), extra: "preserve" });
    const engine = createSearchEngine(Object.freeze([item]));
    expect(engine.search("不可变别名", { sort: "credit-desc" })[0]).toBe(item);
    expect(engine.searchDetailed("冻结课程")[0].course.extra).toBe("preserve");
  });
  test("limits are applied after relevance and filtering", () => {
    const engine = createSearchEngine([course("A", "课程扩展"), course("B", "课程"), course("C", "另一课程")]);
    expect(codes(engine.search("课程", { limit: 1 }))).toEqual(["B"]);
    expect(engine.search("课程", { limit: 0 })).toEqual([]);
    expect(engine.search("课程", { limit: -1 })).toEqual([]);
  });
  test("explicit name sort is composable with search and filters", () => {
    const a = course("A", "B课程", { contexts: [{ credit: 2 }] });
    const b = course("B", "A课程", { contexts: [{ credit: 2 }] });
    expect(codes(createSearchEngine([a, b]).search("课程", { credit: 2, sort: "name" }))).toEqual(["B", "A"]);
  });
  test("empty input returns an empty result under every entry point", () => {
    const engine = createSearchEngine([]);
    expect(engine.search("")).toEqual([]);
    expect(engine.searchDetailed("拼音", { sort: "credit-desc" })).toEqual([]);
  });
});

describe("explicit evidence-only weak title suggestions", () => {
  const evidence = Object.freeze({ kind: "material" as const, title: "笔记/线性代数与空间解析几何/笔记1-分级x-23级.pdf", source: "https://github.com/HIT-Fireworks/22MA15017/tree/d12e090270379c68647db99912b7eba810c6866b/" });
  test("public material titles are related evidence, never injected course aliases", () => {
    const item = Object.freeze(course("22MA15017", "代数与几何B", { relatedTitles: Object.freeze([evidence]) }));
    const engine = createSearchEngine([item]);
    expect(engine.search("线代")).toEqual([]);
    const suggestion = engine.suggestRelated("线代")[0];
    expect(suggestion.course).toBe(item);
    expect(suggestion.strength).toBe("weak");
    expect(suggestion.evidence).toBe(evidence);
    expect(suggestion.matchTier).toBe("subsequence");
    expect(suggestion.reason).toContain("不代表课程同义");
    expect(engine.suggestRelated("量子土豆烤箱")).toEqual([]);
    expect(engine.suggestRelated("")).toEqual([]);
  });
  test("weak suggestions preserve same-context filters, limits and normalized-code deduplication", () => {
    const a = course("Ｒ１", "甲课程", { relatedTitles: [evidence, evidence], contexts: [{ school: "甲", credit: 1 }] });
    const b = course("R1", "乙课程", { relatedTitles: [evidence], contexts: [{ school: "乙", credit: 4 }] });
    const engine = createSearchEngine([a, b]);
    expect(engine.suggestRelated("线代").map(hit => hit.course.code)).toEqual(["Ｒ１"]);
    expect(engine.suggestRelated("线代", { school: "乙", credit: 4 })[0].course).toBe(b);
    expect(engine.suggestRelated("线代", { school: "甲", credit: 4 })).toEqual([]);
    expect(engine.suggestRelated("线代", { limit: 0 })).toEqual([]);
  });
  test("no evidence means no related course guess, even when repositories are shared", () => {
    const engine = createSearchEngine([course("A", "代数与几何B", { repoId: "shared" }), course("B", "另一门课", { repoId: "shared" })]);
    expect(engine.suggestRelated("线代")).toEqual([]);
  });
});
