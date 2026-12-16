import type { ResourceFile } from "./resource-tree";
import { repositoryPath } from "./repository-resource-links";

export const MiB = 1024 * 1024;
export const archiveLimit = 50 * MiB;
export const archiveCount = 20;
export const fileKey = (file: ResourceFile) => `${file.repoId}:${file.commit}:${file.path}`;

export type PreviewKind = "pdf" | "image" | "markdown" | "text" | "archive";

export function previewKind(name: string): PreviewKind | undefined {
  if (/\.pdf$/i.test(name)) return "pdf";
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)) return "image";
  if (/\.(md|markdown)$/i.test(name)) return "markdown";
  if (/\.zip$/i.test(name)) return "archive";
  if (/\.(txt|csv|tsv|json|py|c|cpp|cc|h|hpp|java|html|js|mjs|cjs|ts|mts|tsx|jsx|vue|rs|go|kt|swift|tex|bib|cls|sty|log|sh|bash|zsh|bat|ps1|css|scss|xml|ya?ml|toml|ini|conf|sql|m|r)$/i.test(name)) return "text";
}

export function previewMimeType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif",
  };
  return map[ext] ?? "application/octet-stream";
}

export function codeLanguageLabel(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const labels: Record<string, string> = {
    py: "Python", c: "C", cpp: "C++", cc: "C++", h: "C/C++ Header", hpp: "C++ Header",
    tex: "LaTeX", bib: "BibTeX", json: "JSON", js: "JavaScript", ts: "TypeScript",
    java: "Java", rs: "Rust", go: "Go", sh: "Shell", html: "HTML", css: "CSS",
    xml: "XML", yml: "YAML", yaml: "YAML", toml: "TOML", sql: "SQL", csv: "CSV", txt: "纯文本", m: "MATLAB",
  };
  return labels[ext] ?? (ext ? ext.toUpperCase() : "文本");
}

export interface ZipEntrySummary {
  name: string;
  size: number;
  compressedSize: number;
  isDir: boolean;
}

// Header-only ZIP listing via fflate Unzip without calling file.start() — zero decompression, zero execution.
export async function listZipEntries(bytes: Uint8Array): Promise<{ entries: ZipEntrySummary[]; totalBytes: number; truncated: boolean }> {
  const { Unzip } = await import("fflate");
  const entries: ZipEntrySummary[] = [];
  let totalBytes = 0;
  let truncated = false;
  const maxEntries = 2000;
  const unzipper = new Unzip();
  unzipper.onfile = (entry) => {
    const isDir = entry.name.endsWith("/");
    const size = typeof entry.originalSize === "number" && Number.isFinite(entry.originalSize) ? entry.originalSize : 0;
    const compressedSize = typeof entry.size === "number" && Number.isFinite(entry.size) ? entry.size : 0;
    if (!isDir) totalBytes += size;
    if (entries.length < maxEntries) {
      entries.push({ name: entry.name, size, compressedSize, isDir });
    } else {
      truncated = true;
    }
  };
  unzipper.push(bytes, true);
  entries.sort((a, b) => Number(b.isDir) - Number(a.isDir) || a.name.localeCompare(b.name, "zh-CN"));
  return { entries, totalBytes, truncated };
}

export function fileLocation(origin: string, file: ResourceFile, page = 1) {
  const url = new URL("/lessons/", origin);
  const params = new URLSearchParams({ repo: file.repoId, file: file.path, ref: file.commit });
  if (page > 1) params.set("page", String(page));
  url.hash = params.toString();
  return url.href;
}

export async function copyLocation(file: ResourceFile, page = 1) {
  const url = fileLocation(location.origin, file, page);
  try { await navigator.clipboard.writeText(url); return true; }
  catch { window.prompt("复制资料定位链接", url); return false; }
}

export function archivePlan(files: readonly ResourceFile[]) {
  const batches: ResourceFile[][] = [];
  const oversized: ResourceFile[] = [];
  const seen = new Set<string>();
  let total = 0;
  let bytes = 0;
  let current: ResourceFile[] = [];
  for (const file of files) {
    const key = fileKey(file);
    if (seen.has(key)) continue;
    seen.add(key);
    total += file.size;
    if (file.size > archiveLimit) { oversized.push(file); continue; }
    if (current.length >= archiveCount || bytes + file.size > archiveLimit) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(file);
    bytes += file.size;
  }
  if (current.length) batches.push(current);
  return { batches, oversized, total };
}

// The caller owns the same revocable campus grant as single downloads. Never read
// more than the pinned tree size, even if a redirect returns the wrong object.
export async function readFileBytes(file: ResourceFile, signal: AbortSignal, limit: number) {
  if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > limit)
    throw new Error("文件超过在线处理上限，请使用原文件下载。");
  signal.throwIfAborted();
  const response = await fetch(`${repositoryPath(file)}&direct=1`, {
    credentials: "omit", referrerPolicy: "no-referrer", signal,
  });
  if (!response.ok || !response.body) throw new Error(`读取失败（${response.status}），请改用下载线路。`);
  const bytes = new Uint8Array(file.size);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) {
        await reader.cancel();
        throw new Error("资料大小与目录不符，请刷新后重试。");
      }
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally { reader.releaseLock(); }
  if (offset !== bytes.length) throw new Error("文件未完整接收，请重试。");
  return bytes;
}

export async function packageFiles(files: ResourceFile[], signal: AbortSignal, progress: (count: number) => void) {
  const { batches, oversized } = archivePlan(files);
  if (batches.length !== 1 || oversized.length) throw new Error("请分批打包或单独下载超限文件。");
  const { zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = Object.create(null);
  const failures: ResourceFile[] = [];
  const multi = new Set(files.map((file) => file.repoId)).size > 1;
  let completed = 0;
  for (const file of batches[0]) {
    signal.throwIfAborted();
    const path = multi ? `${file.repoId}/${file.path}` : file.path;
    if (path.split(/[\\/]/).some((part) => !part || part === "." || part === "..") || path in entries) {
      throw new Error("压缩包内路径无效或冲突，请刷新资料目录。");
    }
    try { entries[path] = await readFileBytes(file, signal, archiveLimit); }
    catch (error) {
      if (signal.aborted) throw error;
      failures.push(file);
    }
    progress(++completed);
  }
  signal.throwIfAborted();
  // Store without recompressing already-compressed PDFs/images. Only one bounded
  // batch and its output are resident at once; the next batch is user initiated.
  const count = completed - failures.length;
  const archive = count ? new Blob([zipSync(entries, { level: 0 }).buffer as ArrayBuffer], { type: "application/zip" }) : undefined;
  return { archive, failures, count };
}
