import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { checkResourceDirty } from "./check-resource-dirty.mts";
import { REGISTRY_INPUTS, type RegistrySource } from "./registry-source.mts";

const initialCommit = "a".repeat(40);
const nextCommit = "b".repeat(40);
const siteCommit = "c".repeat(40);
const event = (repoId: string, deliveryId: string) => ({
  key: `resource_event_${repoId}_${deliveryId}`,
  repoId,
  deliveryId,
  after: initialCommit,
});

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "resource-dirty-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const registry: RegistrySource = {
    schemaVersion: 1,
    repository: "HIT-Fireworks/fireworks-course-registry-v2",
    commit: "d".repeat(40),
    generation: 7,
    inputs: {},
  };
  for (const input of REGISTRY_INPUTS) {
    const content = JSON.stringify(input === REGISTRY_INPUTS[0] ? {
      repositories: [
        { repo_id: "A", repo_type: "course", status: "current" },
        { repo_id: "B", repo_type: "shared", status: "current" },
        { repo_id: "RETIRED", repo_type: "course", status: "retired" },
        { repo_id: "CONTROL", repo_type: "control", status: "current" },
      ],
    } : { generation: 7 });
    await mkdir(path.dirname(path.join(root, input)), { recursive: true });
    await writeFile(path.join(root, input), content);
    registry.inputs[input] = createHash("sha256").update(content).digest("hex");
  }
  await writeFile(path.join(root, "data/registry-source.v1.json"), JSON.stringify(registry));
  const meta = {
    registry,
    siteCommit,
    repositories: { A: { commit: initialCommit }, B: { commit: initialCommit } } as Record<string, { commit: string }>,
  };
  const state = {
    built: meta as unknown,
    heads: new Map([["A", initialCommit], ["B", initialCommit]]),
    events: new Map<string, ReturnType<typeof event>>(),
    requests: [] as string[],
    eventStatus: 200,
    ackStatus: 200,
    metadataStatus: 200,
    githubStatus: 200,
    failEvents: false,
    beforeHead: undefined as (() => void) | undefined,
  };
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    state.requests.push(url.pathname);
    if (url.pathname === "/resource-tree/resource-build-meta.json") {
      return Response.json(state.built, { status: state.metadataStatus });
    }
    if (url.pathname === "/api/resource-events/status") {
      if (state.failEvents) throw new Error("event service offline");
      return Response.json({ events: [...state.events.values()] }, { status: state.eventStatus });
    }
    if (url.pathname === "/api/resource-events/ack") {
      if (state.ackStatus !== 200) return new Response("unavailable", { status: state.ackStatus });
      const { keys } = JSON.parse(String(init?.body)) as { keys: string[] };
      for (const key of keys) state.events.delete(key);
      return Response.json({ deleted: keys.length });
    }
    assert.equal(url.hostname, "api.github.com");
    const match = url.pathname.match(/^\/repos\/HIT-Fireworks\/(A|B)\/commits\/main$/);
    assert.ok(match, `Unexpected repository request: ${url.pathname}`);
    const sha = state.heads.get(match[1]);
    state.beforeHead?.();
    return Response.json({ sha }, { status: state.githubStatus });
  }) as typeof fetch;
  const check = (statusSecret = "fixture-secret") => checkResourceDirty({
    root, siteCommit, siteOrigin: "https://site.invalid/", statusSecret, fetcher,
  });
  return { state, meta, registry, check };
}

test("已部署 Registry、站点提交与现行仓库 head 相同时不构建，重复事件可清理", async (t) => {
  const { state, check } = await fixture(t);
  for (const id of ["first", "redelivery"]) {
    const marker = event("A", id);
    state.events.set(marker.key, marker);
  }
  const result = await check();
  assert.equal(result.needsBuild, false);
  assert.equal(result.checked, 2);
  assert.equal(result.acknowledged, 2);
  assert.deepEqual([...state.events.keys()], []);
  assert.deepEqual(state.requests.filter((url) => url.startsWith("/repos/")), [
    "/repos/HIT-Fireworks/A/commits/main", "/repos/HIT-Fireworks/B/commits/main",
  ]);
});

test("Registry 换代即使仓库 head 相同也必须部署，不能提前清理退役仓事件", async (t) => {
  const { state, meta, registry, check } = await fixture(t);
  meta.registry = { ...registry, commit: "e".repeat(40) };
  const marker = event("RETIRED", "old-registry");
  state.events.set(marker.key, marker);
  const result = await check();
  assert.equal(result.registryDirty, true);
  assert.equal(result.needsBuild, true);
  assert.deepEqual(result.dirty, []);
  assert.equal(result.acknowledged, 0);
  assert.equal(state.events.has(marker.key), true);
});

test("只有站点提交变化的手写页面部署滞后也重试，直到线上 siteCommit 追平", async (t) => {
  const { meta, check } = await fixture(t);
  meta.siteCommit = "f".repeat(40);
  const stale = await check();
  assert.equal(stale.registryDirty, false);
  assert.deepEqual(stale.dirty, []);
  assert.equal(stale.siteDirty, true);
  assert.equal(stale.needsBuild, true);
  meta.siteCommit = siteCommit;
  assert.equal((await check()).needsBuild, false);
});

test("新增仓未部署和旧仓未删除均会重建，退役事件只在删除上线后清理", async (t) => {
  const { state, meta, check } = await fixture(t);
  delete meta.repositories.B;
  meta.repositories.RETIRED = { commit: initialCommit };
  const marker = event("RETIRED", "retired");
  state.events.set(marker.key, marker);
  const stale = await check();
  assert.equal(stale.needsBuild, true);
  assert.deepEqual(stale.dirty, [{ repoId: "B", commit: initialCommit }]);
  assert.deepEqual(stale.removedRepositories, ["RETIRED"]);
  assert.equal(stale.acknowledged, 0);
  delete meta.repositories.RETIRED;
  meta.repositories.B = { commit: initialCommit };
  const deployed = await check();
  assert.equal(deployed.needsBuild, false);
  assert.equal(deployed.acknowledged, 1);
});

test("构建失败或只部署较旧资料 commit 时保留事件并重试最新 head", async (t) => {
  const { state, meta, check } = await fixture(t);
  state.heads.set("A", nextCommit);
  const marker = { ...event("A", "new-push"), after: nextCommit };
  state.events.set(marker.key, marker);
  for (let attempt = 0; attempt < 2; attempt++) {
    const stale = await check();
    assert.equal(stale.needsBuild, true);
    assert.deepEqual(stale.dirty, [{ repoId: "A", commit: nextCommit }]);
    assert.equal(stale.acknowledged, 0);
    assert.equal(state.events.has(marker.key), true);
  }
  meta.repositories.A = { commit: nextCommit };
  const deployed = await check();
  assert.equal(deployed.needsBuild, false);
  assert.equal(deployed.acknowledged, 1);
});

test("检查或构建期间新 push 的独立 marker 不会被前一轮 acknowledgment 删除", async (t) => {
  const { state, meta, check } = await fixture(t);
  const old = event("A", "old");
  const fresh = { ...event("A", "during-check"), after: nextCommit };
  state.events.set(old.key, old);
  state.beforeHead = () => {
    state.beforeHead = undefined;
    state.heads.set("A", nextCommit);
    state.events.set(fresh.key, fresh);
  };
  assert.equal((await check()).acknowledged, 1);
  assert.deepEqual([...state.events.keys()], [fresh.key]);
  const pending = await check();
  assert.equal(pending.needsBuild, true);
  assert.equal(pending.acknowledged, 0);
  meta.repositories.A = { commit: nextCommit };
  assert.equal((await check()).acknowledged, 1);
  assert.deepEqual([...state.events.keys()], []);
});

for (const status of [401, 403, 404, 503]) {
  test(`marker 服务 ${status} 不阻断独立的 head 补漏`, async (t) => {
    const { state, check } = await fixture(t);
    state.eventStatus = status;
    state.heads.set("B", nextCommit);
    const result = await check();
    assert.equal(result.needsBuild, true);
    assert.deepEqual(result.dirty, [{ repoId: "B", commit: nextCommit }]);
    assert.equal(result.acknowledged, 0);
  });
}

test("marker 网络失败或未配置 secret 时仍可发现文件变化", async (t) => {
  const { state, check } = await fixture(t);
  state.failEvents = true;
  state.heads.set("A", nextCommit);
  assert.deepEqual((await check()).dirty, [{ repoId: "A", commit: nextCommit }]);
  assert.equal((await check("")).needsBuild, true);
});

test("marker 清理失败不阻断另一个仓的待部署变更", async (t) => {
  const { state, check } = await fixture(t);
  const marker = event("A", "clean");
  state.events.set(marker.key, marker);
  state.heads.set("B", nextCommit);
  state.ackStatus = 503;
  const result = await check();
  assert.equal(result.needsBuild, true);
  assert.equal(result.acknowledged, 0);
  assert.equal(state.events.has(marker.key), true);
});

test("线上构建信息缺失或不完整时不能误判部署成功", async (t) => {
  const { state, registry, check } = await fixture(t);
  for (const built of [null, {}, { registry: { ...registry, inputs: undefined }, siteCommit }]) {
    state.built = built;
    const result = await check();
    assert.equal(result.needsBuild, true);
    assert.equal(result.registryDirty, true);
  }
  state.metadataStatus = 404;
  assert.equal((await check()).needsBuild, true);
});

test("GitHub 权限失败必须中止而不是发布不完整仓库集合或清理事件", async (t) => {
  const { state, check } = await fixture(t);
  const marker = event("A", "unverified");
  state.events.set(marker.key, marker);
  state.githubStatus = 403;
  await assert.rejects(check(), /GitHub API 403/);
  assert.equal(state.events.has(marker.key), true);
  assert.equal(state.requests.includes("/api/resource-events/ack"), false);
});
