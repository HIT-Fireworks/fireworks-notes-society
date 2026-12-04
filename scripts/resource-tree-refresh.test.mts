import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { REGISTRY_INPUTS } from "./registry-source.mts";

const project = path.resolve(import.meta.dirname, "..");
const blob = (name: string, sha: string, size = 1) => ({
  path: `笔记/${name}`, type: "blob", mode: "100644", sha: sha.repeat(40), size,
});
interface RemoteRepository {
  commit: string;
  treeSha: string;
  tree: ReturnType<typeof blob>[];
  truncated?: boolean;
  status?: number;
}
interface Meta {
  siteCommit?: string;
  registry: { generation: number };
  repositories: Record<string, { commit: string; treeSha: string; path: string }>;
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "resource-refresh-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of [
    "scripts/build-resource-tree.mts", "scripts/refresh-resource-tree-cache.mts", "scripts/registry-source.mts",
    ".vitepress/theme/manifest-store.ts", ".vitepress/theme/site-manifest-view.ts", ".vitepress/theme/resource-tree.ts",
  ]) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await cp(path.join(project, file), target);
  }
  const remote: Record<string, RemoteRepository> = {
    A: { commit: "a".repeat(40), treeSha: "b".repeat(40), tree: [blob("原名.txt", "1"), blob("删除.txt", "2"), blob("修改.txt", "3")] },
    B: { commit: "c".repeat(40), treeSha: "d".repeat(40), tree: [blob("旧仓.txt", "4")] },
  };
  // Both the refresh command and its child builder run in this isolated root.
  // The Bun preload rejects every unlisted endpoint; no network is used.
  await writeFile(path.join(root, "bunfig.toml"), 'preload = ["./fixture-fetch.mjs"]\n');
  await writeFile(path.join(root, "fixture-fetch.mjs"), `
import { appendFileSync, readFileSync } from "node:fs";
const repositories = JSON.parse(readFileSync(new URL("./remote.json", import.meta.url), "utf8"));
globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  appendFileSync(new URL("./requests.log", import.meta.url), url.pathname + "\\n");
  if (url.hostname !== "api.github.com") throw new Error("Unexpected network host");
  const match = url.pathname.match(/^\\/repos\\/HIT-Fireworks\\/([^/]+)\\/(commits\\/main|git\\/trees\\/([a-f0-9]{40}))$/);
  const repository = match && repositories[decodeURIComponent(match[1])];
  if (!repository) throw new Error("Unexpected repository request: " + url.pathname);
  if (repository.status) return new Response("GitHub unavailable", { status: repository.status });
  if (match[2] === "commits/main") return Response.json({ sha: repository.commit, commit: { tree: { sha: repository.treeSha } } });
  if (match[3] !== repository.treeSha) throw new Error("Tree was not pinned to the observed commit");
  return Response.json({ tree: repository.tree, truncated: Boolean(repository.truncated) });
};
`);
  const target = path.join(root, "data/resource-tree-cache");
  const metaPath = path.join(target, "resource-build-meta.json");
  async function registry(repoIds: string[], generation: number) {
    const inputs: Record<string, string> = {};
    for (const input of REGISTRY_INPUTS) {
      const content = JSON.stringify(input === REGISTRY_INPUTS[0] ? {
        repositories: [
          ...repoIds.map((repo_id) => ({ repo_id, repo_type: "course", status: "current" })),
          { repo_id: "RETIRED", repo_type: "course", status: "retired" },
          { repo_id: "CONTROL", repo_type: "control", status: "current" },
        ],
      } : { generation });
      await mkdir(path.dirname(path.join(root, input)), { recursive: true });
      await writeFile(path.join(root, input), content);
      inputs[input] = createHash("sha256").update(content).digest("hex");
    }
    await writeFile(path.join(root, "data/registry-source.v1.json"), JSON.stringify({
      schemaVersion: 1, repository: "HIT-Fireworks/fireworks-course-registry-v2",
      commit: generation.toString(16).padStart(40, "0"), generation, inputs,
    }));
  }
  async function run(refresh = true) {
    await writeFile(path.join(root, "remote.json"), JSON.stringify(remote));
    await writeFile(path.join(root, "requests.log"), "");
    const script = refresh ? "refresh-resource-tree-cache.mts" : "build-resource-tree.mts";
    return spawnSync(process.execPath, [path.join(root, "scripts", script), ...(refresh ? [] : [path.join(root, "output")])], {
      cwd: root,
      encoding: "utf8",
      timeout: 10_000,
      env: {
        ...process.env,
        GITHUB_TOKEN: "fixture-token",
        GH_TOKEN: "",
        GITHUB_OWNER: "HIT-Fireworks",
        RESOURCE_TREE_FORCE_GIT: "0",
        FIREWORKS_RESOURCE_TREE_REFRESH: "0",
        FIREWORKS_RESOURCE_TREE_PERSISTENT_DIR: target,
        EO_PAGES_COMMIT_SHA: "9".repeat(40),
      },
    });
  }
  const metadata = async (): Promise<Meta> => JSON.parse(await readFile(metaPath, "utf8"));
  const cachePath = (reference: { path: string }) => path.join(target, reference.path.replace(/^\/+/, ""));
  const requests = async () => (await readFile(path.join(root, "requests.log"), "utf8")).trim().split("\n").filter(Boolean);
  await registry(["A", "B"], 7);
  return { root, remote, registry, run, metadata, metaPath, cachePath, requests };
}

test("刷新只请求现行仓库，Registry 增删仓后重用未变树并移除旧缓存", async (t) => {
  const f = await fixture(t);
  const first = await f.run();
  assert.equal(first.status, 0, first.stderr);
  const initial = await f.metadata();
  assert.deepEqual(Object.keys(initial.repositories), ["A", "B"]);
  const oldPath = f.cachePath(initial.repositories.B);

  f.remote.C = { commit: "e".repeat(40), treeSha: "f".repeat(40), tree: [blob("新仓.txt", "5")] };
  await f.registry(["A", "C"], 8);
  const changed = await f.run();
  assert.equal(changed.status, 0, changed.stderr);
  const current = await f.metadata();
  assert.deepEqual(Object.keys(current.repositories), ["A", "C"]);
  assert.equal(current.registry.generation, 8);
  assert.deepEqual(current.repositories.A, initial.repositories.A);
  await assert.rejects(stat(oldPath), { code: "ENOENT" });
  const calls = await f.requests();
  assert.ok(calls.includes(`/repos/HIT-Fireworks/C/git/trees/${f.remote.C.treeSha}`));
  assert.equal(calls.some((url) => url.includes("/A/git/trees/")), false);
  assert.equal(calls.some((url) => url.includes("/B/") || url.includes("/RETIRED/")), false);

  const before = await readFile(f.metaPath, "utf8");
  const repeated = await f.run();
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.equal(await readFile(f.metaPath, "utf8"), before);
  assert.equal((await f.requests()).some((url) => url.includes("/git/trees/")), false);

  const offline = await f.run(false);
  assert.equal(offline.status, 0, offline.stderr);
  assert.deepEqual(await f.requests(), []);
  const published = JSON.parse(await readFile(path.join(f.root, "output/resource-build-meta.json"), "utf8"));
  assert.equal(published.siteCommit, "9".repeat(40));
  assert.deepEqual(published.repositories, current.repositories);
});

test("固定 commit 的完整 Git Tree 反映资料新增、删除、改名和内容更新", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.run()).status, 0);
  const initial = await f.metadata();
  f.remote.A = {
    commit: "e".repeat(40), treeSha: "f".repeat(40),
    tree: [blob("新名.txt", "1"), blob("修改.txt", "6", 12), blob("新增.txt", "7")],
  };
  const changed = await f.run();
  assert.equal(changed.status, 0, changed.stderr);
  const current = await f.metadata();
  const reference = current.repositories.A;
  assert.equal(reference.commit, f.remote.A.commit);
  assert.equal(reference.treeSha, f.remote.A.treeSha);
  const tree = JSON.parse(await readFile(f.cachePath(reference), "utf8"));
  assert.deepEqual(tree.entries.map((entry: { path: string }) => entry.path).sort(), ["笔记/修改.txt", "笔记/新增.txt", "笔记/新名.txt"].sort());
  assert.deepEqual(tree.entries.find((entry: { path: string }) => entry.path === "笔记/修改.txt"), {
    path: "笔记/修改.txt", name: "修改.txt", type: "blob", mode: "100644", sha: "6".repeat(40), size: 12, category: "笔记",
  });
  await assert.rejects(stat(f.cachePath(initial.repositories.A)), { code: "ENOENT" });
});

test("GitHub HEAD 拒绝或 Tree 截断时刷新失败，现有完整缓存不被部分输出替换", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.run()).status, 0);
  const initial = await f.metadata();
  const metaBefore = await readFile(f.metaPath, "utf8");
  const treeBefore = await readFile(f.cachePath(initial.repositories.A), "utf8");
  f.remote.A = { ...f.remote.A, commit: "e".repeat(40), treeSha: "f".repeat(40), truncated: true };
  const truncated = await f.run();
  assert.notEqual(truncated.status, 0);
  assert.match(truncated.stderr, /Git Tree 超过 API 单响应限制/);
  assert.equal(await readFile(f.metaPath, "utf8"), metaBefore);
  assert.equal(await readFile(f.cachePath(initial.repositories.A), "utf8"), treeBefore);

  f.remote.A.status = 403;
  const denied = await f.run();
  assert.notEqual(denied.status, 0);
  assert.match(denied.stderr, /GitHub API 403/);
  assert.equal(await readFile(f.metaPath, "utf8"), metaBefore);
  assert.equal(await readFile(f.cachePath(initial.repositories.A), "utf8"), treeBefore);
});
