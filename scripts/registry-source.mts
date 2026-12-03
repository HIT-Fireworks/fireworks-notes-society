import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const REGISTRY_INPUTS = [
  "data/repository-manifest.no-collection.v4.json",
  "config/repository-topology.v4.json",
  "config/repository-file-routes.v4.json",
] as const;

export interface RegistrySource {
  schemaVersion: 1;
  repository: string;
  commit: string;
  generation: number;
  inputs: Record<string, string>;
}

export async function readRegistrySource(root: string): Promise<RegistrySource> {
  const source = JSON.parse(
    await readFile(path.join(root, "data/registry-source.v1.json"), "utf8"),
  ) as RegistrySource;
  for (const input of REGISTRY_INPUTS) {
    const digest = createHash("sha256")
      .update(await readFile(path.join(root, input)))
      .digest("hex");
    if (source.inputs[input] !== digest)
      throw new Error(`Registry 输入与同步来源不一致：${input}；请重新同步 Registry`);
  }
  return source;
}

export function sameRegistrySource(
  left: RegistrySource | undefined,
  right: RegistrySource,
): boolean {
  return Boolean(
    left &&
    left.schemaVersion === right.schemaVersion &&
    left.repository === right.repository &&
    left.commit === right.commit &&
    left.generation === right.generation &&
    REGISTRY_INPUTS.every((input) => left.inputs?.[input] === right.inputs[input]),
  );
}
