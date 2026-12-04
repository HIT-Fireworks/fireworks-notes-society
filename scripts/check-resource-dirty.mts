import { appendFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { readManifestView } from "../.vitepress/theme/manifest-store";
import { repositoryManifestFields } from "../.vitepress/theme/site-manifest-view";
import path from "node:path";
import { readRegistrySource, sameRegistrySource, type RegistrySource } from "./registry-source.mts";

interface ResourceEvent {
  key: string;
  repoId: string;
  deliveryId: string;
}

interface BuildMeta {
  siteCommit?: string;
  registry?: RegistrySource;
  repositories?: Record<string, { commit: string }>;
}

export async function checkResourceDirty({
  root,
  siteCommit,
  siteOrigin,
  owner = "HIT-Fireworks",
  statusSecret = "",
  token = "",
  fetcher = fetch,
}: {
  root: string;
  siteCommit: string;
  siteOrigin: string;
  owner?: string;
  statusSecret?: string;
  token?: string;
  fetcher?: typeof fetch;
}) {
  siteOrigin = siteOrigin.replace(/\/$/, "");
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "HIT-Fireworks-resource-daily-check",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  async function readEvents(): Promise<ResourceEvent[]> {
    if (!statusSecret) {
      console.warn("RESOURCE_STATUS_SECRET 未配置；跳过 marker 读取，继续执行每日 head 补漏核对。");
      return [];
    }
    try {
      const response = await fetcher(`${siteOrigin}/api/resource-events/status`, {
        headers: {
          "x-resource-status-secret": statusSecret,
          "Cache-Control": "no-cache",
        },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`resource event status ${response.status}`);
      const payload = (await response.json()) as { events: ResourceEvent[] };
      return payload.events.filter((event) => event.key && event.repoId && event.deliveryId);
    } catch (error) {
      // Markers are supplementary: a broken Edge Function must not disable the
      // independent Registry/head reconciliation that can repair its deployment.
      console.warn(`marker 读取失败，保留事件并继续 head 补漏核对：${error}`);
      return [];
    }
  }

  async function acknowledge(keys: string[]): Promise<number> {
    if (!keys.length || !statusSecret) return 0;
    try {
      const response = await fetcher(`${siteOrigin}/api/resource-events/ack`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-resource-status-secret": statusSecret,
        },
        body: JSON.stringify({ keys }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`resource event ack ${response.status}`);
      return keys.length;
    } catch (error) {
      console.warn(`marker 清理未确认，后续每日任务将重试：${error}`);
      return 0;
    }
  }

  const registry = await readRegistrySource(root);
  let built: BuildMeta = {};
  try {
    const response = await fetcher(`${siteOrigin}/resource-tree/resource-build-meta.json`, {
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`resource build metadata ${response.status}`);
    built = (await response.json()) ?? {};
  } catch (error) {
    console.warn(`无法确认线上构建版本，将重试部署：${error}`);
  }
  const registryDirty = !sameRegistrySource(built.registry, registry);
  const siteDirty = built.siteCommit !== siteCommit;
  const manifest = readManifestView<{
    repositories: Array<{ repo_id: string; repo_type: string; status: string }>;
  }>(path.join(root, "data/repository-manifest.no-collection.v4.json"), repositoryManifestFields);
  const repos = manifest.repositories
    .filter((repo) => repo.status === "current" && ["course", "shared", "competition"].includes(repo.repo_type))
    .map((repo) => repo.repo_id)
    .sort();

  // Capture event keys before heads. A push arriving during this check/build
  // has its own key and cannot be removed by this snapshot's acknowledgment.
  const events = await readEvents();
  const currentByRepo = new Map<string, string>();
  let next = 0;
  async function worker() {
    while (next < repos.length) {
      const repoId = repos[next++];
      const endpoint = `/repos/${owner}/${encodeURIComponent(repoId)}/commits/main`;
      const response = await fetcher(`https://api.github.com${endpoint}`, {
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`GitHub API ${response.status}: ${endpoint}`);
      const current = (await response.json()) as { sha: string };
      currentByRepo.set(repoId, current.sha);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, repos.length) }, () => worker()));

  const dirty = repos
    .filter((repoId) => built.repositories?.[repoId]?.commit !== currentByRepo.get(repoId))
    .map((repoId) => ({ repoId, commit: currentByRepo.get(repoId)! }));
  const removedRepositories = Object.keys(built.repositories ?? {})
    .filter((repoId) => !currentByRepo.has(repoId))
    .sort();
  const cleanEventKeys = events
    .filter((event) => {
      if (registryDirty || siteDirty) return false;
      if (!currentByRepo.has(event.repoId)) {
        // Retired repositories are clean only after the deployed Registry and
        // repository set both reflect their removal, never undefined === undefined.
        return !built.repositories?.[event.repoId];
      }
      return built.repositories?.[event.repoId]?.commit === currentByRepo.get(event.repoId);
    })
    .map((event) => event.key);
  const acknowledged = await acknowledge(cleanEventKeys);
  return {
    checked: repos.length,
    events: events.length,
    acknowledged,
    registryDirty,
    siteDirty,
    removedRepositories,
    dirty,
    needsBuild: registryDirty || siteDirty || dirty.length > 0 || removedRepositories.length > 0,
  };
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dir, "..");
  const result = await checkResourceDirty({
    root,
    siteCommit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim(),
    owner: process.env.GITHUB_OWNER || "HIT-Fireworks",
    siteOrigin: process.env.SITE_ORIGIN || "https://fireworks.jwyihao.top",
    statusSecret: process.env.RESOURCE_STATUS_SECRET || "",
    token: process.env.RESOURCE_GITHUB_TOKEN || process.env.GITHUB_TOKEN || "",
  });
  console.log(JSON.stringify(result, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, `dirty=${result.needsBuild}\ndirty_count=${result.dirty.length}\n`);
  }
}
