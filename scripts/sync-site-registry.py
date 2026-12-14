#!/usr/bin/env python3
"""从固定 Registry commit 同步主站快照与页面范围，不向上游写入。"""
from __future__ import annotations

import argparse
import base64
import filecmp
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "HIT-Fireworks/fireworks-course-registry-v2"
REMOTE = f"https://github.com/{REPOSITORY}.git"
INPUTS = {
    "repository-manifest.json": "data/repository-manifest.no-collection.v4.json",
    "repository-topology.v4.json": "config/repository-topology.v4.json",
    "repository-file-routes.v4.json": "config/repository-file-routes.v4.json",
}
PROVENANCE = "data/registry-source.v1.json"
CLASSIFICATION_REPORT = "classification-drift-report.json"
PAGE_SCOPES = (
    "config/resource-page-repositories.v1.json",
    "config/resource-page-scopes.v1.json",
)

spec = importlib.util.spec_from_file_location(
    "site_registry_validation", ROOT / "scripts/validate-registry.py"
)
assert spec and spec.loader
validation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validation)


def git_environment() -> dict[str, str]:
    # Git authentication exists only in the child environment, never in a URL,
    # checkout config, receipt, command-line argument or tracked file.
    result = {
        **os.environ,
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_COUNT": "2",
        "GIT_CONFIG_KEY_0": "credential.helper",
        "GIT_CONFIG_VALUE_0": "",
        "GIT_CONFIG_KEY_1": "core.askPass",
        "GIT_CONFIG_VALUE_1": "",
    }
    token = os.environ.get("RESOURCE_GITHUB_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        credentials = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        result.update({
            "GIT_CONFIG_COUNT": "3",
            "GIT_CONFIG_KEY_2": "http.https://github.com/.extraHeader",
            "GIT_CONFIG_VALUE_2": f"Authorization: Basic {credentials}",
        })
    return result


def git(root: Path, *args: str) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        env=git_environment(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        timeout=300,
    )
    if result.returncode:
        raise RuntimeError(f"git {args[0]} 失败：{result.stderr.decode(errors='replace').strip()}")
    return result.stdout


def resolve_commit(root: Path, ref: str) -> str:
    commit = git(root, "rev-parse", "--verify", "--end-of-options", f"{ref}^{{commit}}").decode().strip()
    validation.require(re.fullmatch(r"[a-f0-9]{40}", commit), "Registry commit 不是完整 SHA-1")
    return commit


def checkout_registry(destination: Path, ref: str) -> str:
    validation.require(ref and not ref.startswith("-") and not any(c.isspace() for c in ref), "非法 Registry ref")
    git(destination, "init", "--quiet")
    git(destination, "fetch", "--quiet", "--no-tags", "--depth=1", "--", REMOTE, ref)
    commit = resolve_commit(destination, "FETCH_HEAD")
    if re.fullmatch(r"[a-fA-F0-9]{40}", ref):
        validation.require(commit == ref.lower(), "Registry 返回的 commit 与固定 ref 不符")
    # The site's inputs are self-contained; do not check out the separate
    # Registry curriculum record tree or execute any upstream scripts.
    git(destination, "sparse-checkout", "set", "--no-cone", "--", *[f"/{name}" for name in INPUTS], "/.fireworks-json/")
    git(destination, "checkout", "--quiet", "--detach", commit)
    return commit


def pinned_blobs(registry_root: Path, commit: str, paths: list[str]) -> dict[str, str]:
    entries = {}
    for entry in git(registry_root, "ls-tree", "-rz", commit, "--", *paths).split(b"\0"):
        if entry:
            metadata, name = entry.split(b"\t", 1)
            mode, kind, oid = metadata.decode().split()
            validation.require(mode in {"100644", "100755"} and kind == "blob", "Registry 输入必须是普通文件")
            entries[name.decode()] = oid
    validation.require(set(entries) == set(paths), f"Registry commit 缺少输入：{sorted(set(paths) - set(entries))}")
    return entries


def root_contents(registry_root: Path, commit: str) -> dict[str, bytes]:
    entries = pinned_blobs(registry_root, commit, list(INPUTS))
    contents = {}
    for name, oid in entries.items():
        source = registry_root / name
        validation.require(not source.is_symlink() and source.is_file(), f"缺少 Registry 根输入：{name}")
        validation.require(source.stat().st_size <= 8 * 1024 * 1024, f"JSON 未分片或超限：{name}")
        content = source.read_bytes()
        digest = hashlib.sha1(f"blob {len(content)}\0".encode())
        digest.update(content)
        validation.require(digest.hexdigest() == oid, f"Registry 工作副本与 commit 不一致：{name}")
        contents[name] = content
    return contents


def pinned_classification_report(registry_root: Path, commit: str) -> dict[str, Any]:
    oid = pinned_blobs(registry_root, commit, [CLASSIFICATION_REPORT])[CLASSIFICATION_REPORT]
    size = int(git(registry_root, "cat-file", "-s", oid))
    validation.require(size <= 8 * 1024 * 1024, "classification drift report 超限")
    # The report is validation-only: sparse checkouts need not materialize it,
    # and mutable checkout bytes must never approve a different pinned report.
    report = validation.parse(git(registry_root, "cat-file", "blob", oid))
    validation.require(isinstance(report, dict), "classification drift report 必须为对象")
    return report


class _SnapshotStore(validation.Store):
    def __init__(self, path: Path, registry_root: Path):
        self.registry_root = registry_root
        super().__init__(path)

    def read_bytes(self, path: Path) -> bytes:
        if path.exists():
            return super().read_bytes(path)
        source = self.registry_root / path.relative_to(self.parent)
        validation.require(not source.parent.is_symlink(), f"分片目录不得为链接：{source.parent}")
        content = super().read_bytes(source)
        # Capture each referenced shard once, without sharing a mutable inode.
        # Store verifies these bytes; pin checking and publication use this copy.
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        return content


def verify_pinned_shards(registry_root: Path, commit: str, stores: list) -> None:
    dependencies = {
        dependency.relative_to(store.parent).as_posix(): dependency
        for store in stores
        for dependency in store.dependencies - {store.path}
    }
    paths = sorted(dependencies)
    if not paths:
        return
    pinned = pinned_blobs(registry_root, commit, paths)
    # A valid on-disk content hash is insufficient if the dependency is missing
    # or has different bytes in Git: that commit would fail on a fresh checkout.
    actual = git(registry_root, "hash-object", "--no-filters", "--", *[str(dependencies[name]) for name in paths]).decode().splitlines()
    for name, oid in zip(paths, actual):
        validation.require(oid == pinned[name], f"Registry 分片与 commit 不一致：{name}")


def existing_bytes(path: Path) -> bytes | None:
    validation.require(not path.is_symlink(), f"目标不得为链接：{path}")
    if not path.exists():
        return None
    validation.require(path.is_file(), f"目标不是普通文件：{path}")
    return path.read_bytes()


def save(path: Path, content: bytes) -> bool:
    if existing_bytes(path) == content:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".registry-", delete=False) as handle:
        temporary = Path(handle.name)
        try:
            handle.write(content)
            handle.close()
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
    return True


def sync_page_scopes(root: Path, registry_root: Path) -> None:
    subprocess.run(
        ["python3", str(ROOT / "scripts/sync-resource-page-repositories.py"),
         "--root", str(root), "--registry-root", str(registry_root)],
        check=True,
    )


def sync_snapshot(root: Path, registry_root: Path, ref: str) -> dict[str, Any]:
    root, registry_root = root.resolve(), registry_root.resolve()
    commit = resolve_commit(registry_root, ref)
    validation.require(resolve_commit(registry_root, "HEAD") == commit, "Registry checkout HEAD 与请求的 ref 不符")
    contents = root_contents(registry_root, commit)
    report = pinned_classification_report(registry_root, commit)
    with tempfile.TemporaryDirectory(prefix="site-registry-input-") as temporary:
        snapshot_root = Path(temporary)
        for name, content in contents.items():
            (snapshot_root / name).write_bytes(content)
        stores = [_SnapshotStore(snapshot_root / name, registry_root) for name in INPUTS]
        result = validation.validate(snapshot_root, stores=stores, require_classification=True, classification_report=report)
        verify_pinned_shards(registry_root, commit, stores)
        return _publish_snapshot(root, snapshot_root, commit, contents, stores, result)


def _publish_snapshot(root: Path, snapshot_root: Path, commit: str, contents: dict[str, bytes], stores: list, result: dict) -> dict[str, Any]:
    topology = stores[1].object()
    generation = topology.get("generation")
    validation.require(type(generation) is int and generation > 0, "Registry generation 无效")
    provenance = {
        "schemaVersion": 1,
        "repository": REPOSITORY,
        "commit": commit,
        "generation": generation,
        "inputs": {
            target: hashlib.sha256(contents[source]).hexdigest()
            for source, target in INPUTS.items()
        },
    }

    # Validate all destination collisions before the scope helper can write.
    # Each root resolves its own sibling .fireworks-json, including config roots.
    copies: dict[Path, Path] = {}
    live_shards: dict[Path, set[Path]] = {}
    for store, target_name in zip(stores, INPUTS.values()):
        target_parent = root / Path(target_name).parent
        for directory in (target_parent, target_parent / ".fireworks-json"):
            validation.require(not directory.is_symlink(), f"目标目录不得为链接：{directory}")
        existing_bytes(root / target_name)
        live = live_shards.setdefault(target_parent / ".fireworks-json", set())
        for source in store.dependencies - {store.path}:
            target = target_parent / source.relative_to(store.parent)
            live.add(target)
            validation.require(not target.is_symlink(), f"目标分片不得为链接：{target}")
            if target.exists():
                validation.require(target.is_file() and filecmp.cmp(source, target, shallow=False), f"内容寻址分片冲突：{target}")
            else:
                copies[target] = source
    existing_bytes(root / PROVENANCE)
    before_scopes = {name: existing_bytes(root / name) for name in PAGE_SCOPES}

    # The helper must see the old manifest to resolve retired repository scopes.
    sync_page_scopes(root, snapshot_root)
    changed = [name for name, before in before_scopes.items() if existing_bytes(root / name) != before]
    for target, source in sorted(copies.items()):
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".registry-", delete=False) as handle:
            temporary = Path(handle.name)
            handle.close()
            try:
                shutil.copyfile(source, temporary)
                os.replace(temporary, target)
            finally:
                temporary.unlink(missing_ok=True)
        changed.append(target.relative_to(root).as_posix())
    # Dependencies precede root pointers; the manifest and receipt are last.
    for source in reversed(INPUTS):
        target_name = INPUTS[source]
        if save(root / target_name, contents[source]):
            changed.append(target_name)
    encoded = (json.dumps(provenance, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode()
    if save(root / PROVENANCE, encoded):
        changed.append(PROVENANCE)
    # The old roots must remain readable until all new roots have been published.
    # Topology and routes share a shard directory; keep their combined closure.
    for directory, live in live_shards.items():
        for path in directory.glob("*.json"):
            if path in live or not re.fullmatch(r"[0-9a-f]{64}", path.stem):
                continue
            if path.is_symlink() or not path.is_file():
                continue
            with path.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != path.stem:
                    continue
            path.unlink()
            changed.append(path.relative_to(root).as_posix())
    return {"changed": bool(changed), "changedPaths": sorted(changed), "source": provenance, "validation": result}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", default="main", help="Registry commit、分支或 tag；正式发布建议完整 commit SHA")
    parser.add_argument("--root", type=Path, default=ROOT, help="主站根目录")
    parser.add_argument("--registry-root", type=Path, help="复用已固定到 --ref 的本地 Registry checkout")
    args = parser.parse_args()
    root = args.root.resolve()
    try:
        if args.registry_root:
            result = sync_snapshot(root, args.registry_root, args.ref)
        else:
            workspace = root / ".workspaces"
            workspace.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix="site-registry-", dir=workspace) as temporary:
                registry_root = Path(temporary)
                commit = checkout_registry(registry_root, args.ref)
                result = sync_snapshot(root, registry_root, commit)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if output := os.environ.get("GITHUB_OUTPUT"):
            with open(output, "a", encoding="utf8") as handle:
                handle.write(f"changed={str(result['changed']).lower()}\n")
                handle.write(f"commit={result['source']['commit']}\n")
                handle.write(f"generation={result['source']['generation']}\n")
        return 0
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Registry 同步失败：{error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
