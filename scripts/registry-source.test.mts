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
