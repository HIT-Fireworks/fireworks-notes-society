import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { loadConfigFromFile } from "vite";
import { manifestJsonSourceFiles, readManifestJson, readManifestView, type ManifestFields } from "../.vitepress/theme/manifest-store.ts";

function fixture(t: TestContext) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "fireworks-json-"));
  const root = path.join(directory, "manifest.json");
  const store = path.join(directory, ".fireworks-json");
  fs.mkdirSync(store);
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return {
    directory, root, store,
    rootValue(value: unknown) {
      fs.writeFileSync(root, JSON.stringify(value));
    },
    part(value: unknown) {
      const bytes = Buffer.from(JSON.stringify(value));
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      fs.writeFileSync(path.join(store, `${sha256}.json`), bytes);
      return { sha256, bytes: bytes.length };
    },
  };
}

function wrapper(kind: string, parts: unknown[]) {
  return { $fireworks_shards: 1, kind, parts };
}

test("普通旧 JSON 完整保留未知字段、空值和对象键", (t) => {
  const f = fixture(t);
  const original = JSON.parse('{"unknown":{"__proto__":{"safe":true}},"empty":"","array":[],"object":{},"null":null}');
  f.rootValue(original);
  assert.deepEqual(readManifestJson(f.root), original);
  assert.deepEqual(manifestJsonSourceFiles(f.root), [f.root]);
});

test("数组多分片无损保留方案身份、重复课程 occurrence 和未知字段", (t) => {
  const f = fixture(t);
  const record = {
    source_kind: "execution", entry_cohort: "2024", plan_version: "修订版",
    major_full_name: "同名专业（方向）", program_type: "本科",
    record_id: "record-1", relation: "execution-module", course_code: "001",
    unknown: { empty: "", values: [null, {}] },
  };
  const second = { ...record, record_id: "record-2" };
  f.rootValue(wrapper("array", [f.part([record, record]), f.part([second, "", {}])]));
  assert.deepEqual(readManifestJson(f.root), [record, record, second, "", {}]);
});

test("对象分片、多层嵌套引用始终相对原始根目录恢复", (t) => {
  const f = fixture(t);
  const leaf = f.part(["甲", "乙"]);
  const middle = f.part([{ courses: wrapper("array", [leaf]) }]);
  const first = f.part({ plans: wrapper("array", [middle]) });
  const second = f.part(JSON.parse('{"__proto__":{"safe":true},"unknown":0}'));
  f.rootValue(wrapper("object", [first, second]));
  const result = readManifestJson<Record<string, unknown>>(f.root);
  assert.deepEqual(result.plans, [{ courses: ["甲", "乙"] }]);
  assert.deepEqual(Object.keys(result), ["plans", "__proto__", "unknown"]);
  assert.equal(Object.getPrototypeOf(result), Object.prototype);
  assert.deepEqual(result.__proto__, { safe: true });
  assert.deepEqual(new Set(manifestJsonSourceFiles(f.root)), new Set([
    f.root, ...[leaf, middle, first, second].map((part) => path.join(f.store, `${part.sha256}.json`)),
  ]));
});

test("合法共享分片可多次引用且不会被判为循环或去重", (t) => {
  const f = fixture(t);
  const shared = f.part([{ record_id: "same" }]);
  f.rootValue({ left: wrapper("array", [shared, shared]), right: wrapper("array", [shared]) });
  assert.deepEqual(readManifestJson(f.root), {
    left: [{ record_id: "same" }, { record_id: "same" }], right: [{ record_id: "same" }],
  });
});

test("保留键、版本、类型、空引用和额外字段无效时抛错", (t) => {
  const f = fixture(t);
  const part = f.part([]);
  for (const invalid of [
    { $fireworks_shards: 2, kind: "array", parts: [part] },
    { $fireworks_shards: 1 }, wrapper("other", [part]), wrapper("array", []),
    { $fireworks_shards: 1, kind: "array", parts: {} },
    { ...wrapper("array", [part]), extra: true },
  ]) {
    f.rootValue({ nested: invalid });
    assert.throws(() => readManifestJson(f.root), /分片协议无效/);
  }
});

test("拒绝非法哈希、路径字段及负数、溢出或超限字节数", (t) => {
  const f = fixture(t);
  const valid = f.part([]);
  for (const invalid of [
    { ...valid, sha256: "../escape" }, { ...valid, sha256: "A".repeat(64) },
    { ...valid, sha256: "/absolute" }, { ...valid, path: "../outside.json" },
    ...[-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1, 8 * 1024 * 1024 + 1, "2"].map((bytes) => ({ ...valid, bytes })),
  ]) {
    f.rootValue(wrapper("array", [invalid]));
    assert.throws(() => readManifestJson(f.root), /分片引用/);
  }
});

test("缺失分片、错误字节数及哈希不符均阻止读取", (t) => {
  const f = fixture(t);
  const part = f.part([1]);
  f.rootValue(wrapper("array", [{ ...part, bytes: part.bytes + 1 }]));
  assert.throws(() => readManifestJson(f.root), /字节数/);
  f.rootValue(wrapper("array", [part]));
  fs.writeFileSync(path.join(f.store, `${part.sha256}.json`), "[2]");
  assert.throws(() => readManifestJson(f.root), /哈希/);
  fs.unlinkSync(path.join(f.store, `${part.sha256}.json`));
  assert.throws(() => readManifestJson(f.root), /无法读取源文件/);
});

test("对象跨分片重复键和分片类型不匹配均抛错", (t) => {
  const f = fixture(t);
  f.rootValue(wrapper("object", [f.part({ same: 1 }), f.part({ same: 2 })]));
  assert.throws(() => readManifestJson(f.root), /重复键/);
  for (const [kind, value] of [["array", {}], ["object", []], ["array", null], ["object", "text"]] as const) {
    f.rootValue(wrapper(kind, [f.part(value)]));
    assert.throws(() => readManifestJson(f.root), /分片内容不是/);
  }
});

test("同一路径共享解析缓存且根变化后返回新内容", (t) => {
  const f = fixture(t);
  f.rootValue({ value: 1 });
  const first = readManifestJson(f.root);
  assert.equal(readManifestJson(path.join(f.directory, ".", "manifest.json")), first);
  f.rootValue({ value: 200 });
  assert.deepEqual(readManifestJson(f.root), { value: 200 });
  assert.notEqual(readManifestJson(f.root), first);
});

test("独立 Vite 构建入口共享解析结果且分片变化后共同失效", { timeout: 60000 }, async (t) => {
  const f = fixture(t);
  const part = f.part([{ record_id: "shared-record" }]);
  f.rootValue(wrapper("array", [part]));
  const source = path.resolve(import.meta.dirname, "../.vitepress/theme/manifest-store.ts");
  const loaders = await Promise.all(["first", "second"].map(async (name) => {
    const file = path.join(f.directory, `${name}.mts`);
    fs.writeFileSync(file, `import { readManifestJson, readManifestView } from ${JSON.stringify(source)};\nexport default { load: () => readManifestJson(${JSON.stringify(f.root)}), view: (fields, verifyOmitted = false) => readManifestView(${JSON.stringify(f.root)}, fields, verifyOmitted) };\n`);
    const loaded = await loadConfigFromFile({ command: "build", mode: "production" }, file);
    assert.ok(loaded);
    return loaded.config as { load(): unknown; view(fields: ManifestFields, verifyOmitted?: boolean): unknown };
  }));
  const first = loaders[0].load();
  assert.equal(loaders[1].load(), first);
  const view = loaders[0].view({ record_id: true });
  assert.deepEqual(view, [{ record_id: "shared-record" }]);
  assert.notEqual(view, first);
  assert.equal(loaders[1].view({ record_id: true }), view);
  const verified = loaders[0].view({ record_id: true }, true);
  assert.notEqual(verified, view);
  assert.equal(loaders[1].view({ record_id: true }, true), verified);
  assert.deepEqual(loaders[1].view({ unknown: true }), [{}]);
  fs.writeFileSync(path.join(f.store, `${part.sha256}.json`), "[0]");
  for (const loader of loaders) {
    assert.throws(() => loader.load(), /字节数|哈希/);
    assert.throws(() => loader.view({ record_id: true }), /字节数|哈希/);
    assert.throws(() => loader.view({ record_id: true }, true), /字节数|哈希/);
  }
  f.part([{ record_id: "shared-record" }]);
  const restored = loaders[1].load();
  assert.deepEqual(restored, first);
  assert.notEqual(restored, first);
  assert.equal(loaders[0].load(), restored);
  const restoredView = loaders[0].view({ record_id: true });
  assert.deepEqual(restoredView, view);
  assert.notEqual(restoredView, view);
  assert.equal(loaders[1].view({ record_id: true }), restoredView);
});

test("缓存后分片篡改或删除不会返回过期数据，修复后可恢复", (t) => {
  const f = fixture(t);
  const part = f.part([1]);
  f.rootValue(wrapper("array", [part]));
  assert.deepEqual(readManifestJson(f.root), [1]);
  const file = path.join(f.store, `${part.sha256}.json`);
  fs.writeFileSync(file, "[2]");
  fs.utimesSync(file, new Date(0), new Date(0));
  assert.throws(() => readManifestJson(f.root), /哈希/);
  f.part([1]);
  assert.deepEqual(readManifestJson(f.root), [1]);
  fs.unlinkSync(file);
  assert.throws(() => readManifestJson(f.root), /无法读取源文件/);
});

test("缓存后的存储目录替换为越界联接时拒绝读取", (t) => {
  const f = fixture(t);
  const part = f.part([1]);
  f.rootValue(wrapper("array", [part]));
  assert.deepEqual(readManifestJson(f.root), [1]);
  const outside = path.join(f.directory, "outside");
  fs.renameSync(f.store, outside);
  fs.symlinkSync(outside, f.store, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => readManifestJson(f.root), /符号链接或目录联接/);
});

test("分片文件符号链接即使内容和哈希有效也会拒绝", (t) => {
  const f = fixture(t);
  const part = f.part([1]);
  const file = path.join(f.store, `${part.sha256}.json`);
  const outside = path.join(f.directory, "outside.json");
  fs.renameSync(file, outside);
  try {
    fs.symlinkSync(outside, file, "file");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    t.skip("当前系统未授予创建文件符号链接权限");
    return;
  }
  f.rootValue(wrapper("array", [part]));
  assert.throws(() => readManifestJson(f.root), /符号链接或目录联接/);
});

test("深层分片链明确报错而非递归栈溢出", (t) => {
  const f = fixture(t);
  let value: unknown = [];
  for (let index = 0; index < 260; index++) value = wrapper("array", [f.part([value])]);
  f.rootValue(value);
  assert.throws(() => readManifestJson(f.root), /层级过深/);
});

test("根及单个分片内的重复键包含转义等价键均拒绝", (t) => {
  const f = fixture(t);
  for (const content of ['{"key":1,"key":2}', '{"nested":{"key":1,"\\u006bey":2}}']) {
    fs.writeFileSync(f.root, content);
    assert.throws(() => readManifestJson(f.root), /重复键/);
    const bytes = Buffer.from(content);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    fs.writeFileSync(path.join(f.store, `${sha256}.json`), bytes);
    f.rootValue(wrapper("object", [{ sha256, bytes: bytes.length }]));
    assert.throws(() => readManifestJson(f.root), /重复键/);
  }
});

test("JSON 键扫描不会将字符串内容或不同对象同名键视作重复", (t) => {
  const f = fixture(t);
  const original = { key: '"key":1,\\"key\\":2', nested: { key: 2 }, list: [{ key: 3 }, { key: 4 }] };
  f.rootValue(original);
  assert.deepEqual(readManifestJson(f.root), original);
});

test("投影对内联和分片根、嵌套数组选择精确字段并保留缺失、空值和错误类型", (t) => {
  const f = fixture(t);
  const fields: ManifestFields = {
    repositories: { name: true }, plans: { plan_id: true, courses: { record_id: true, details: { label: true } }, metadata: true },
    absent: true, ["__proto__"]: { safe: true },
  };
  const courses = [{ record_id: "first", details: { label: "课", ignored: 1 }, evidence: [1] },
    [{ record_id: "second", details: null }], null, "malformed", 7, {}];
  const plan = { plan_id: "plan", courses, metadata: { unknown: [1, { keep: true }] }, ignored: true };
  const expected = {
    repositories: [{ name: "repo" }, null, "malformed"],
    plans: [{ plan_id: "plan", courses: [{ record_id: "first", details: { label: "课" } },
      [{ record_id: "second", details: null }], null, "malformed", 7, {}], metadata: plan.metadata }],
    ["__proto__"]: { safe: true },
  };
  const inline = { repositories: [{ name: "repo", ignored: 1 }, null, "malformed"], plans: [plan],
    ["__proto__"]: { safe: true, ignored: 1 }, constructor: "not selected" };
  const sharded = wrapper("object", [f.part({ repositories: wrapper("array", [f.part(inline.repositories)]) }),
    f.part(wrapper("object", [f.part({ plans: wrapper("array", [f.part([{ ...plan, courses: wrapper("array", [f.part(courses)]) }])]),
      ["__proto__"]: inline.__proto__, constructor: inline.constructor })]))]);
  for (const root of [inline, sharded]) {
    f.rootValue(root);
    for (const verify of [false, true]) {
      const result = readManifestView(f.root, fields, verify);
      assert.deepEqual(result, expected);
      assert.equal(Object.getPrototypeOf(result), Object.prototype);
    }
  }
  for (const malformed of [null, "invalid", 1, false, [null, "invalid"]]) {
    f.rootValue(malformed);
    assert.deepEqual(readManifestView(f.root, fields), malformed);
  }
});

test("共享分片在不同字段投影、完整字段和完整读取间互不污染", (t) => {
  const f = fixture(t);
  const evidence = [{ line: 1, unknown: true }];
  const record = { record_id: "r", course_name: "同名课", evidence };
  const shared = f.part([{ ...record, evidence: wrapper("array", [f.part(evidence)]) }]);
  f.rootValue({ left: wrapper("array", [shared, shared]), right: wrapper("array", [shared]), all: wrapper("array", [shared]) });
  const fields: ManifestFields = { left: { record_id: true }, right: { course_name: true }, all: true };
  for (const verify of [false, true]) {
    const result = readManifestView(f.root, fields, verify);
    assert.deepEqual(result, { left: [{ record_id: "r" }, { record_id: "r" }], right: [{ course_name: "同名课" }], all: [record] });
    assert.equal(readManifestView(f.root, { all: true, right: { course_name: true }, left: { record_id: true } }, verify), result);
    assert.deepEqual(readManifestJson(f.root), { left: [record, record], right: [record], all: [record] });
    assert.deepEqual(readManifestView(f.root, { left: { course_name: true } }, verify), { left: [{ course_name: "同名课" }, { course_name: "同名课" }] });
    assert.equal(readManifestView(f.root, fields, verify), result);
  }
});

test("仓库投影不打开未选中依赖，完整校验发现被省略的嵌套分片损坏", (t) => {
  const f = fixture(t);
  const repos = f.part([{ name: "repo" }]);
  const evidence = f.part([1]);
  const descriptor = f.part([{ evidence: wrapper("array", [evidence]) }]);
  const plans = f.part([{ plan_id: "p" }]);
  f.rootValue({ repositories: wrapper("array", [repos]), descriptors: wrapper("array", [descriptor]), plans: wrapper("array", [plans]) });
  const fields = { repositories: true } as const;
  const fast = readManifestView(f.root, fields);
  const verified = readManifestView(f.root, fields, true);
  const full = readManifestJson(f.root);
  fs.writeFileSync(path.join(f.store, `${evidence.sha256}.json`), "[2]");
  assert.equal(readManifestView(f.root, fields), fast);
  assert.throws(() => readManifestView(f.root, fields, true), /哈希/);
  assert.throws(() => readManifestJson(f.root), /哈希/);
  assert.deepEqual(verified, { repositories: [{ name: "repo" }] });
  assert.deepEqual(full, { repositories: [{ name: "repo" }], descriptors: [{ evidence: [1] }], plans: [{ plan_id: "p" }] });
  f.part([1]);
  const repaired = readManifestView(f.root, fields, true);
  assert.deepEqual(repaired, verified);
  assert.notEqual(repaired, verified);
  fs.unlinkSync(path.join(f.store, `${plans.sha256}.json`));
  assert.equal(readManifestView(f.root, fields), fast);
  assert.deepEqual(readManifestView(f.root, { repositories: { name: true } }), fast);
  assert.throws(() => readManifestView(f.root, fields, true), /无法读取源文件/);
});

test("完整校验也检查未选中分片的协议、类型和跨分片重复键", (t) => {
  const f = fixture(t);
  for (const invalid of [
    { $fireworks_shards: 2, kind: "array", parts: [f.part([])] },
    wrapper("array", [f.part({ wrong: true })]),
    wrapper("object", [f.part({ duplicate: 1 }), f.part({ duplicate: 2 })]),
  ]) {
    f.rootValue({ repositories: [], omitted: invalid });
    assert.deepEqual(readManifestView(f.root, { repositories: true }), { repositories: [] });
    assert.throws(() => readManifestView(f.root, { repositories: true }, true), /分片协议无效|分片内容不是|重复键/);
  }
});

test("选中分片的损坏、符号链接以及跨对象分片的未选中重复键都拒绝", (t) => {
  const f = fixture(t);
  const part = f.part([{ record_id: "a" }]);
  const file = path.join(f.store, `${part.sha256}.json`);
  f.rootValue(wrapper("array", [part]));
  const fields = { record_id: true } as const;
  const first = readManifestView(f.root, fields);
  fs.writeFileSync(file, JSON.stringify([{ record_id: "b" }]));
  assert.throws(() => readManifestView(f.root, fields), /哈希/);
  assert.deepEqual(first, [{ record_id: "a" }]);
  f.part([{ record_id: "a" }]);
  const outside = path.join(f.directory, "outside.json");
  fs.renameSync(file, outside);
  fs.symlinkSync(outside, file, "file");
  assert.throws(() => readManifestView(f.root, fields), /符号链接或目录联接/);
  f.rootValue(wrapper("object", [f.part({ kept: 1, duplicate: 1 }),
    f.part(wrapper("object", [f.part({ duplicate: 2 })]))]));
  assert.throws(() => readManifestView(f.root, { kept: true }), /重复键/);
});

test("投影读取复用 UTF-8、重复键及深度校验", (t) => {
  const f = fixture(t);
  for (const bytes of [Buffer.from('{"key":1,"\\u006bey":2}'), Buffer.from([0x5b, 0x22, 0xff, 0x22, 0x5d])]) {
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    fs.writeFileSync(path.join(f.store, `${sha256}.json`), bytes);
    f.rootValue({ selected: wrapper("object", [{ sha256, bytes: bytes.length }]) });
    assert.throws(() => readManifestView(f.root, { selected: true }), /重复键|UTF-8 JSON/);
  }
  let value: unknown = [];
  for (let index = 0; index < 260; index++) value = wrapper("array", [f.part([value])]);
  f.rootValue({ repositories: [], omitted: value });
  assert.deepEqual(readManifestView(f.root, { repositories: true }), { repositories: [] });
  assert.throws(() => readManifestView(f.root, { repositories: true }, true), /层级过深/);
});

test("根和所选依赖变化后更新投影，课程行身份、重复项和顺序不被静默改写", (t) => {
  const f = fixture(t);
  const rows = [
    { record_id: "r1", plan_version: "原版", course_code: "001", course_name: "同名课" },
    { record_id: "r2", plan_version: "修订版", course_code: "001", course_name: "同名课" },
  ];
  const fields = { record_id: true, plan_version: true, course_code: true } as const;
  const selected = rows.map(({ course_name, ...row }) => row);
  const part = f.part(rows);
  f.rootValue(wrapper("array", [part, part]));
  const first = readManifestView(f.root, fields, true);
  assert.deepEqual(first, [...selected, ...selected]);
  f.rootValue(wrapper("array", [f.part([rows[1], rows[0], rows[1]])]));
  const second = readManifestView(f.root, fields, true);
  assert.deepEqual(second, [selected[1], selected[0], selected[1]]);
  assert.notEqual(second, first);
  assert.deepEqual(first, [...selected, ...selected]);
  f.rootValue(wrapper("array", [part, { ...part, bytes: part.bytes + 1 }]));
  assert.throws(() => readManifestView(f.root, fields, true), /字节数/);
  assert.deepEqual(second, [selected[1], selected[0], selected[1]]);
});

test("仓库投影在不打开省略分片时仍拒绝超大分片根，普通旧 JSON 不受此限制", (t) => {
  const f = fixture(t);
  const part = f.part([1]);
  fs.unlinkSync(path.join(f.store, `${part.sha256}.json`));
  const padding = "x".repeat(8 * 1024 * 1024);
  f.rootValue({ repositories: [], note: "$fireworks_shards", padding });
  assert.deepEqual(readManifestView(f.root, { repositories: true }), { repositories: [] });
  const root = JSON.stringify({ repositories: [], omitted: wrapper("array", [part]), padding });
  for (const content of [root, root.replace('"$fireworks_shards"', '"\\u0024fireworks_shards"')]) {
    fs.writeFileSync(f.root, content);
    assert.throws(() => readManifestView(f.root, { repositories: true }), /分片根文件超过 8MiB/);
    assert.throws(() => readManifestJson(f.root), /分片根文件超过 8MiB/);
  }
});
