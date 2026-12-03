import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { createServer } from "vite";
import { courseCatalogDeliveryPlugin } from "../.vitepress/theme/course-catalog-delivery.ts";

const pageMap = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../config/resource-page-repositories.v1.json"), "utf8")) as {
  pages: Record<string, { path: string; repoIds: string[] }>;
};

test("页面资料加载器拒绝未知范围，局部页面不借用全部资料范围", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "resource-page-scopes-"));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [courseCatalogDeliveryPlugin()],
    server: { middlewareMode: true },
    appType: "custom",
  });
  const state = globalThis as typeof globalThis & { __fireworksResourceSnapshots?: Map<string, unknown> };
  const previousCache = state.__fireworksResourceSnapshots;
  const previousFetch = globalThis.fetch;
  const calls: string[] = [];
  try {
    const ssr = await server.ssrLoadModule("virtual:repository-resources");
    for (const unknown of ["/missing-page", "/", "/lessons/not-a-scope"]) {
      await assert.rejects(ssr.loadRepositoryResources(unknown), /资料范围未配置/);
    }

    state.__fireworksResourceSnapshots = new Map();
    globalThis.fetch = (async (input) => {
      const url = String(input);
      calls.push(url);
      const commit = "a".repeat(40);
      const treeSha = "b".repeat(40);
      if (url.startsWith("/api/resource-head/")) return Response.json({ commit, treeSha });
      assert.ok(url.startsWith("/resource-tree/v1/"), url);
      const repoId = decodeURIComponent(url.split("/")[3]);
      return Response.json({
        schemaVersion: 1, repoId, commit, treeSha,
        entries: [
          { type: "tree", path: "笔记", name: "笔记", category: "笔记" },
          { type: "blob", path: "笔记/资料.txt", name: "资料.txt", category: "笔记", size: 8 },
        ],
      });
    }) as typeof fetch;
    const loaded = await server.pluginContainer.load("\0virtual:repository-resources");
    const source = typeof loaded === "string" ? loaded : loaded?.code;
    assert.ok(source);
    const modulePath = path.join(root, "repository-resources.mjs");
    writeFileSync(modulePath, source);
    const browser = await import(pathToFileURL(modulePath).href);
    for (const unknown of ["/missing-page", "/", "/lessons/not-a-scope"]) {
      await assert.rejects(browser.loadRepositoryResources(unknown), /资料范围未配置/);
    }
    assert.deepEqual(calls, []);

    const narrow = pageMap.pages["【公共课】/【公共课】大学化学/index.md"];
    const files = await browser.loadRepositoryResources(narrow.path + "/");
    assert.deepEqual(files.map((file: { repoId: string }) => file.repoId).sort(), narrow.repoIds);
    assert.ok(files.every((file: { path: string }) => file.path === "笔记/资料.txt"));
    const lessons = await browser.loadRepositoryResources("/lessons");
    assert.deepEqual(lessons.map((file: { repoId: string }) => file.repoId).sort(), pageMap.pages["lessons/index.md"].repoIds);
    assert.ok(lessons.some((file: { repoId: string }) => !narrow.repoIds.includes(file.repoId)));
    const requestedBeforeUnknown = calls.length;
    await assert.rejects(browser.loadRepositoryResources("/lessons/unknown"), /资料范围未配置/);
    assert.equal(calls.length, requestedBeforeUnknown);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCache) state.__fireworksResourceSnapshots = previousCache;
    else delete state.__fireworksResourceSnapshots;
    await server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
