#!/usr/bin/env python3
"""按固定页面路由范围同步资料仓库；在导入 Registry 快照前执行。"""
from __future__ import annotations

import argparse
from html.parser import HTMLParser
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile

_spec = importlib.util.spec_from_file_location(
    "resource_page_registry_validation", Path(__file__).with_name("validate-registry.py")
)
assert _spec and _spec.loader
_validator = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_validator)
Store = _validator.Store
Invalid = _validator.Invalid
require = _validator.require

MATERIAL_TYPES = {"course", "shared", "competition"}
ROUTE_KINDS = {"curriculum-course", "special-topic"}
SCOPES = Path("config/resource-page-scopes.v1.json")
PAGE_MAP = Path("config/resource-page-repositories.v1.json")
DESCRIPTION = "手写导航页到资料仓库 ID 的范围映射；不保存文件列表，资料文件由对应仓库 Git Tree 提供。"


def read_config(path: Path) -> dict:
    document = _validator.parse(path.read_bytes())
    require(isinstance(document, dict) and document.get("schemaVersion") == 1,
            f"页面范围格式无效：{path}")
    require(isinstance(document.get("pages"), dict), f"页面范围缺少 pages：{path}")
    return document


def material_repositories(root: Path) -> dict:
    store = Store(_validator.locations(root)[0])
    document = store.object()
    repositories = {}
    for value in store.items(document["repositories"], "array"):
        repository = store.object(value)
        if repository.get("repo_type") not in MATERIAL_TYPES or repository.get("status") != "current":
            continue
        repo_id = repository["repo_id"]
        require(repo_id not in repositories, f"资料仓库重复：{repo_id}")
        repositories[repo_id] = repository["physical_repository_id"]
    return repositories


def repository_routes(root: Path, repositories: dict) -> dict:
    store = Store(_validator.locations(root)[2])
    document = store.object()
    routes = {}
    for value in store.items(document["repository_routes"], "array"):
        route = store.object(value)
        if route["kind"] not in ROUTE_KINDS:
            continue
        key = (route["kind"], route["route_key"])
        require(key not in routes, f"资料路由重复：{key}")
        repo_id = route["repo_id"]
        require(repo_id in repositories, f"资料路由指向非现行资料仓：{key} → {repo_id}")
        require(route["physical_repository_id"] == repositories[repo_id],
                f"资料路由物理仓身份不符：{key}")
        routes[key] = repo_id
    require(set(repositories) <= set(routes.values()), "现行资料仓缺少课程或专题路由")
    return routes


def resolve_pages(scopes: dict, repositories: dict, routes: dict) -> dict:
    pages = {}
    paths = set()
    for name, scope in scopes.items():
        _validator.safe_path(name)
        require(isinstance(scope, dict), f"页面范围无效：{name}")
        page_path = scope.get("path")
        require(isinstance(page_path, str) and page_path.startswith("/")
                and page_path == "/" + page_path.strip("/"), f"页面路径无效：{name}")
        require(page_path not in paths, f"页面路径重复：{page_path}")
        paths.add(page_path)
        if scope.get("kind") == "all-managed-material":
            require("routeKeys" not in scope, f"全部资料范围不得混入局部路由：{name}")
            ids = set(repositories)
        else:
            require(scope.get("kind") == "repository-routes", f"未知页面范围类型：{name}")
            selectors = scope.get("routeKeys")
            require(isinstance(selectors, dict) and selectors and set(selectors) <= ROUTE_KINDS,
                    f"页面缺少明确课程或专题路由：{name}")
            ids = set()
            for kind, keys in selectors.items():
                require(isinstance(keys, list) and keys and all(isinstance(key, str) and key for key in keys),
                        f"页面路由键无效：{name}")
                require(len(keys) == len(set(keys)), f"页面路由键重复：{name}")
                for key in keys:
                    require((kind, key) in routes, f"页面路由已失效，需复核原范围：{name} → {kind}:{key}")
                    ids.add(routes[kind, key])
        require(ids, f"页面没有可导航的资料仓库：{name}")
        pages[name] = {"path": page_path, "repoIds": sorted(ids)}
    return pages


class ResourcePageCalls(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.calls = []

    def handle_starttag(self, tag, attrs):
        if tag == "repositoryresourcepage":
            self.calls.append(attrs)


def validate_page_sources(root: Path, pages: dict) -> None:
    for name, page in pages.items():
        source = root / name
        require(source.is_file(), f"页面范围对应的源页面不存在：{name}")
        parser = ResourcePageCalls()
        parser.feed(source.read_text(encoding="utf-8"))
        parser.close()
        require(parser.calls, f"源页面缺少 RepositoryResourcePage 资料组件：{name}")
        for attrs in parser.calls:
            paths = [value for key, value in attrs if key == "path"]
            bound_path = any(key.split(".", 1)[0] in {":path", "v-bind:path", "v-bind"} for key, _ in attrs)
            require(paths == [page["path"]] and not bound_path,
                    f"页面资料组件 path 与范围不一致：{name} → {page['path']}")


def sync(root: Path, registry_root: Path) -> dict:
    scopes = read_config(root / SCOPES)["pages"]
    previous = read_config(root / PAGE_MAP)["pages"]
    for name, page in previous.items():
        _validator.safe_path(name)
        if name not in scopes:
            require(not (root / name).exists(), f"固定范围缺少现有手写页面：{name}")
        else:
            require(page["path"] == scopes[name]["path"], f"手写页面路径被更改：{name}")

    # Old IDs are only used for input validation and the change report. Never
    # inherit all members of an intermediate repository into a page's scope.
    old_repositories = material_repositories(root)
    repositories = material_repositories(registry_root)
    previous_ids = {repo_id for page in previous.values() for repo_id in page["repoIds"]}
    unknown = previous_ids - old_repositories.keys() - repositories.keys()
    require(not unknown, f"原页面引用未知资料仓库：{sorted(unknown)}")
    routes = repository_routes(registry_root, repositories)
    pages = resolve_pages(scopes, repositories, routes)
    validate_page_sources(root, pages)
    document = {"schemaVersion": 1, "description": DESCRIPTION, "pages": pages}
    content = (json.dumps(document, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    output = root / PAGE_MAP
    if output.read_bytes() != content:
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=f".{output.name}.", delete=False) as temporary:
            temporary.write(content)
            temporary_path = Path(temporary.name)
        try:
            os.replace(temporary_path, output)
        finally:
            temporary_path.unlink(missing_ok=True)
    return {
        "pages": len(pages),
        "changedPages": sum(previous.get(name) != pages.get(name) for name in previous.keys() | pages.keys()),
        "retiredReferencesRemoved": len(previous_ids - repositories.keys()),
        "managedMaterialRepositories": len(repositories),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--registry-root", type=Path, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(sync(args.root.resolve(), args.registry_root.resolve()), ensure_ascii=False))
        return 0
    except (Invalid, OSError, KeyError, TypeError) as error:
        print(f"资料页面范围同步失败：{error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
