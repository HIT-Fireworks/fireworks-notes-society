import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readRegistrySource, sameRegistrySource, REGISTRY_INPUTS, type RegistrySource } from "./registry-source.mts";

test("Registry 绑定换代即使仓库 head 不变也使旧构建过期", () => {
  const source: RegistrySource = {
    schemaVersion: 1,
    repository: "HIT-Fireworks/fireworks-course-registry-v2",
    commit: "a".repeat(40),
    generation: 7,
    inputs: Object.fromEntries(REGISTRY_INPUTS.map((input) => [input, "b".repeat(64)])),
  };
  assert.equal(sameRegistrySource(undefined, source), false);
  assert.equal(sameRegistrySource({ ...source, commit: "c".repeat(40) }, source), false);
  assert.equal(sameRegistrySource({ ...source, generation: 6 }, source), false);
  assert.equal(sameRegistrySource({ ...source, inputs: { ...source.inputs, [REGISTRY_INPUTS[0]]: "d".repeat(64) } }, source), false);
  assert.equal(sameRegistrySource({ ...source, inputs: Object.fromEntries(Object.entries(source.inputs).reverse()) }, source), true);
});

test("构建拒绝未按同步来源更新的课程绑定输入", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "fireworks-registry-source-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const content = "{\"generation\":7}";
  const digest = createHash("sha256").update(content).digest("hex");
  for (const input of REGISTRY_INPUTS) {
    await mkdir(path.dirname(path.join(root, input)), { recursive: true });
    await writeFile(path.join(root, input), content);
  }
  const source: RegistrySource = {
    schemaVersion: 1,
    repository: "HIT-Fireworks/fireworks-course-registry-v2",
    commit: "a".repeat(40),
    generation: 7,
    inputs: Object.fromEntries(REGISTRY_INPUTS.map((input) => [input, digest])),
  };
  await writeFile(path.join(root, "data/registry-source.v1.json"), JSON.stringify(source));
  assert.deepEqual(await readRegistrySource(root), source);
  await writeFile(path.join(root, REGISTRY_INPUTS[0]), "{\"generation\":6}");
  await assert.rejects(readRegistrySource(root), /Registry 输入与同步来源不一致/);
});

test("分类规则和展示分片改变时，即使仓库绑定、head 和代次不变也使旧构建过期", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "fireworks-classification-source-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source: RegistrySource = {
    schemaVersion: 1,
    repository: "HIT-Fireworks/fireworks-course-registry-v2",
    commit: "a".repeat(40),
    generation: 7,
    inputs: {},
  };
  const manifest = {
    classification: { ruleset_digest: "b".repeat(64) },
    course_descriptors: {
      $fireworks_shards: 1,
      kind: "array",
      parts: [{ sha256: "c".repeat(64), bytes: 100 }],
    },
  };
  for (const input of REGISTRY_INPUTS) {
    await mkdir(path.dirname(path.join(root, input)), { recursive: true });
    const content = JSON.stringify(input === REGISTRY_INPUTS[0] ? manifest : { generation: 7 });
    await writeFile(path.join(root, input), content);
    source.inputs[input] = createHash("sha256").update(content).digest("hex");
  }
  const receipt = path.join(root, "data/registry-source.v1.json");
  await writeFile(receipt, JSON.stringify(source));
  let previous = await readRegistrySource(root);
  for (const change of ["rules", "attributes"]) {
    if (change === "rules") manifest.classification.ruleset_digest = "d".repeat(64);
    else manifest.course_descriptors.parts[0].sha256 = "e".repeat(64);
    const content = JSON.stringify(manifest);
    await writeFile(path.join(root, REGISTRY_INPUTS[0]), content);
    await assert.rejects(readRegistrySource(root), /Registry 输入与同步来源不一致/);
    source.inputs[REGISTRY_INPUTS[0]] = createHash("sha256").update(content).digest("hex");
    await writeFile(receipt, JSON.stringify(source));
    const next = await readRegistrySource(root);
    assert.equal(sameRegistrySource(previous, next), false);
    assert.equal(next.commit, previous.commit);
    assert.equal(next.generation, previous.generation);
    assert.deepEqual(REGISTRY_INPUTS.slice(1).map((input) => next.inputs[input]),
      REGISTRY_INPUTS.slice(1).map((input) => previous.inputs[input]));
    previous = next;
  }
});
