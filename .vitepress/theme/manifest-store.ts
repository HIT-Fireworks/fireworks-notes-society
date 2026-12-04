import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";

const MAX_BYTES = 8 * 1024 * 1024;
const RESERVED = "$fireworks_shards";
const MAX_CACHED_READS = 16;
export type ManifestFields = { readonly [key: string]: true | ManifestFields };
type Selection = true | ManifestFields | false;
type JsonObject = Record<string, unknown>;
interface CachedJson {
  value: unknown;
  dependencies: Map<string, string>;
}
// Vite 独立打包的入口共享缓存；完整读取、投影及校验模式必须分别存储。
const cacheKey = Symbol.for("fireworks.manifest-store.v2");
const cacheOwner = globalThis as typeof globalThis & {
  [cacheKey]?: Map<string, CachedJson>;
};
const cache = (cacheOwner[cacheKey] ??= new Map<string, CachedJson>());

function fail(message: string): never {
  throw new Error(`JSON 分片读取失败：${message}`);
}

function object(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stamp(file: string): string {
  const stat = fs.lstatSync(file, { bigint: true });
  if (stat.isSymbolicLink()) fail("不允许符号链接或目录联接");
  const identity = `${stat.dev}:${stat.ino}:${stat.mode}:${fs.realpathSync(file)}`;
  // 目录只跟踪身份和边界；增删未读取的分片不应使仓库投影视图失效。
  return stat.isDirectory() ? identity : `${identity}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

function unchanged(dependencies: Map<string, string>): boolean {
  for (const [dependency, version] of dependencies) {
    if (stamp(dependency) !== version) return false;
  }
  return true;
}

function selectionKey(fields: true | ManifestFields, depth = 0): string {
  if (depth > 256) fail("JSON 嵌套或分片引用层级过深");
  return fields === true ? "true" : `[${Object.keys(fields).sort()
    .map((key) => `[${JSON.stringify(key)},${selectionKey(fields[key], depth + 1)}]`).join(",")}]`;
}

function fieldSelection(fields: Selection, key: string): Selection {
  return fields === true ? true : fields !== false && Object.hasOwn(fields, key) ? fields[key] : false;
}

function parse(bytes: Buffer, root = false): unknown {
  let text: string;
  let value: unknown;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    value = JSON.parse(text);
  } catch {
    return fail("文件不是有效的 UTF-8 JSON");
  }
  // 原生解析负责语法；单遍扫描检查解码后键，并独立于投影执行分片根大小限制。
  const containers: (Set<string> | null)[] = [];
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === "{" || character === "[") {
      containers.push(character === "{" ? new Set() : null);
      if (containers.length > 256) fail("JSON 嵌套或分片引用层级过深");
    } else if (character === "}" || character === "]") {
      containers.pop();
    } else if (character === '"') {
      const start = index++;
      let escaped = false;
      while (text[index] !== '"') {
        if (text[index] === "\\") {
          escaped = true;
          index++;
        }
        index++;
      }
      let next = index + 1;
      while (text[next] === " " || text[next] === "\t" || text[next] === "\r" || text[next] === "\n") next++;
      if (text[next] === ":") {
        const key = escaped ? JSON.parse(text.slice(start, index + 1)) as string : text.slice(start + 1, index);
        if (root && bytes.length > MAX_BYTES && key === RESERVED) fail("分片根文件超过 8MiB");
        const keys = containers[containers.length - 1]!;
        if (keys.has(key)) fail("JSON 对象包含重复键");
        keys.add(key);
      }
    }
  }
  return value;
}

function load(file: string, fields: true | ManifestFields = true, verifyOmitted = true): CachedJson {
  const absolute = path.resolve(file);
  try {
    const key = JSON.stringify([absolute, selectionKey(fields), verifyOmitted]);
    const previous = cache.get(key);
    if (previous && unchanged(previous.dependencies)) {
      cache.delete(key);
      cache.set(key, previous);
      return previous;
    }
    const dependencies = new Map<string, string>();
    function track(dependency: string): void {
      const version = stamp(dependency);
      const previousVersion = dependencies.get(dependency);
      if (previousVersion !== undefined && previousVersion !== version) fail("读取期间源文件发生变化");
      dependencies.set(dependency, version);
    }
    track(absolute);
    const rootDirectory = fs.realpathSync(path.dirname(absolute));
    const store = path.join(rootDirectory, ".fireworks-json");
    const active = new Set<string>();
    let storeChecked = false;

    function shardKind(value: JsonObject): "array" | "object" {
      if (Object.keys(value).length !== 3 || value[RESERVED] !== 1 ||
          (value.kind !== "array" && value.kind !== "object") ||
          !Array.isArray(value.parts) || value.parts.length === 0) {
        fail("保留字段对应的分片协议无效");
      }
      return value.kind;
    }

    // 分片直接并入最终投影；不缓存解析后的分片，避免保留已略过的证据或错误复用另一投影。
    function appendParts(references: unknown[], kind: "array" | "object", selection: Selection, depth: number,
      result: unknown[] | JsonObject | undefined, keys: Set<string> | undefined): void {
      for (const reference of references) {
        if (!object(reference) || Object.keys(reference).length !== 2 ||
            typeof reference.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(reference.sha256) ||
            !Number.isSafeInteger(reference.bytes) || typeof reference.bytes !== "number" ||
            reference.bytes <= 0 || reference.bytes > MAX_BYTES) {
          fail("分片引用的哈希、字节数或字段无效");
        }
        const hash = reference.sha256;
        if (active.has(hash)) fail("检测到循环分片引用");
        if (!storeChecked) {
          track(store);
          if (!fs.lstatSync(store).isDirectory()) fail("分片存储路径不是目录");
          const relativeStore = path.relative(rootDirectory, fs.realpathSync(store));
          if (relativeStore !== ".fireworks-json") fail("分片存储目录越界");
          storeChecked = true;
        }
        const partFile = path.join(store, `${hash}.json`);
        track(partFile);
        const stat = fs.lstatSync(partFile);
        if (!stat.isFile() || stat.size !== reference.bytes || stat.size > MAX_BYTES) fail("分片文件类型或字节数不符");
        const relative = path.relative(store, fs.realpathSync(partFile));
        if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`) || relative !== `${hash}.json`) fail("分片文件越界");
        const bytes = fs.readFileSync(partFile);
        if (bytes.length !== reference.bytes || createHash("sha256").update(bytes).digest("hex") !== hash) fail("分片文件哈希或字节数不符");
        active.add(hash);
        try {
          append(parse(bytes), kind, selection, depth + 1, result, keys);
        } finally {
          active.delete(hash);
        }
      }
    }

    function append(value: unknown, kind: "array" | "object", selection: Selection, depth: number,
      result: unknown[] | JsonObject | undefined, keys: Set<string> | undefined): void {
      if (depth > 256) fail("JSON 嵌套或分片引用层级过深");
      if (object(value) && Object.hasOwn(value, RESERVED)) {
        if (shardKind(value) !== kind) fail(kind === "array" ? "数组分片内容不是数组" : "对象分片内容不是对象");
        appendParts(value.parts as unknown[], kind, selection, depth, result, keys);
      } else if (kind === "array") {
        if (!Array.isArray(value)) fail("数组分片内容不是数组");
        for (const item of value) {
          const resolved = resolve(item, selection, depth + 1);
          if (result) (result as unknown[]).push(resolved);
        }
      } else {
        if (!object(value)) fail("对象分片内容不是对象");
        for (const key of Object.keys(value)) {
          if (keys!.has(key)) fail("对象分片包含重复键");
          keys!.add(key);
          const selected = fieldSelection(selection, key);
          if (selected === false && !verifyOmitted) continue;
          const resolved = resolve(value[key], selected, depth + 1);
          if (selected !== false) {
            Object.defineProperty(result, key, { value: resolved, enumerable: true, writable: true, configurable: true });
          }
        }
      }
    }

    function resolve(value: unknown, selection: Selection, depth = 0): unknown {
      if (depth > 256) fail("JSON 嵌套或分片引用层级过深");
      if (Array.isArray(value)) {
        for (let index = 0; index < value.length; index++) {
          const resolved = resolve(value[index], selection, depth + 1);
          if (selection !== false) value[index] = resolved;
        }
        return selection === false ? undefined : value;
      }
      if (!object(value)) return selection === false ? undefined : value;
      if (Object.hasOwn(value, RESERVED)) {
        const kind = shardKind(value);
        const result = selection === false ? undefined : kind === "array" ? [] : {};
        appendParts(value.parts as unknown[], kind, selection, depth, result, kind === "object" ? new Set() : undefined);
        return result;
      }
      if (selection === true || selection === false) {
        for (const key of Object.keys(value)) {
          const resolved = resolve(value[key], selection, depth + 1);
          if (selection) value[key] = resolved;
        }
        return selection ? value : undefined;
      }
      // Keep a compact row, not the oversized property table of the source row.
      const projected: JsonObject = {};
      for (const key of Object.keys(value)) {
        const selected = fieldSelection(selection, key);
        if (selected === false) {
          if (verifyOmitted) resolve(value[key], false, depth + 1);
          continue;
        }
        const resolved = resolve(value[key], selected, depth + 1);
        if (key === "__proto__") Object.defineProperty(projected, key, { value: resolved, enumerable: true, writable: true, configurable: true });
        else projected[key] = resolved;
      }
      return projected;
    }
    const bytes = fs.readFileSync(absolute);
    const value = resolve(parse(bytes, true), fields);
    if (!unchanged(dependencies)) fail("读取期间源文件发生变化");
    const loaded = { value, dependencies };
    // 校验全部成功后才替换；失败的其他投影或新版本不会污染上一次有效结果。
    cache.delete(key);
    cache.set(key, loaded);
    while (cache.size > MAX_CACHED_READS) cache.delete(cache.keys().next().value!);
    return loaded;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("JSON 分片读取失败：")) throw error;
    const code = (error as NodeJS.ErrnoException)?.code;
    return fail(`无法读取源文件${typeof code === "string" ? `（${code}）` : ""}`);
  }
}

/** 构建期共享只读结果；根、分片或存储目录的元数据变化会使缓存失效。 */
export function readManifestJson<T>(file: string): T {
  return load(file).value as T;
}

/** 只保留选定字段；完整校验模式另以流式遍历验证被省略字段引用的分片。 */
export function readManifestView<T>(file: string, fields: ManifestFields, verifyOmitted = false): T {
  return load(file, fields, verifyOmitted).value as T;
}

/** 返回实际读取的根及分片文件；复用同一解析结果，不重复解析 JSON。 */
export function manifestJsonSourceFiles(file: string): string[] {
  return [...load(file).dependencies.keys()].filter((dependency) => path.extname(dependency) === ".json");
}

/** 数据准备结束后释放原始清单；下一次读取仍重新校验所有依赖。 */
export function releaseManifestJsonCache(): void {
  cache.clear();
}
