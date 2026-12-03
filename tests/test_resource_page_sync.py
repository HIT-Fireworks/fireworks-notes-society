import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "resource_page_sync", ROOT / "scripts/sync-resource-page-repositories.py"
)
assert spec and spec.loader
syncer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(syncer)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def repository(repo_id, codes=(), repo_type="course", status="current"):
    return {
        "repo_id": repo_id,
        "repo_type": repo_type,
        "status": status,
        "physical_repository_id": "physical-" + repo_id,
        "course_codes": list(codes),
    }


def route(key, repo_id, kind="curriculum-course"):
    return {"kind": kind, "route_key": key, "repo_id": repo_id,
            "physical_repository_id": "physical-" + repo_id}


def scope(path, *codes):
    return {"path": path, "kind": "repository-routes", "originPrefix": path[1:],
            "routeKeys": {"curriculum-course": list(codes)}}


class ResourcePageSyncTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name) / "site"
        self.registry = Path(temporary.name) / "registry"
        self.old_manifest = self.root / "data/repository-manifest.no-collection.v4.json"
        self.manifest = self.registry / "repository-manifest.json"
        self.routes = self.registry / "repository-file-routes.v4.json"
        self.output = self.root / syncer.PAGE_MAP
        self.inputs = self.root / syncer.SCOPES
        write_json(self.old_manifest, {"repositories": [
            repository("retired", ["A", "B", "C"]), repository("stable", ["D"]),
        ]})
        self.repositories = [
            repository("split-a", ["A", "C"]), repository("split-b", ["B"]),
            repository("stable", ["D"]), repository("topic", repo_type="shared"),
            repository("control", repo_type="control"),
            repository("template", repo_type="template"),
            repository("obsolete", ["Z"], status="retired"),
        ]
        self.route_rows = [route("A", "split-a"), route("B", "split-b"),
                           route("C", "split-a"), route("D", "stable"),
                           route("SPECIAL-TOPIC", "topic", "special-topic")]
        self.write_registry()
        write_json(self.output, {"schemaVersion": 1, "pages": {
            "学院/index.md": {"path": "/学院", "repoIds": ["retired"]},
            "学院/甲/index.md": {"path": "/学院/甲", "repoIds": ["retired"]},
            "公共/index.md": {"path": "/公共", "repoIds": ["stable"]},
        }})
        self.scopes = {
            "学院/index.md": scope("/学院", "A", "B"),
            "学院/甲/index.md": scope("/学院/甲", "A"),
            "公共/index.md": scope("/公共", "D"),
            "lessons/index.md": {"path": "/lessons", "kind": "all-managed-material"},
        }
        self.write_scopes()
        for name in self.scopes:
            page = self.root / name
            page.parent.mkdir(parents=True, exist_ok=True)
            page.write_text(
                f'# Fixture page\n\n<RepositoryResourcePage path="{self.scopes[name]["path"]}" />\n',
                encoding="utf-8",
            )

    def write_registry(self):
        write_json(self.manifest, {"repositories": self.repositories})
        write_json(self.routes, {"repository_routes": self.route_rows})

    def write_scopes(self):
        write_json(self.inputs, {"schemaVersion": 1, "pages": self.scopes})

    def pages(self):
        return json.loads(self.output.read_text(encoding="utf-8"))["pages"]

    def test_split_and_retired_repositories_preserve_each_original_range(self):
        syncer.sync(self.root, self.registry)
        pages = self.pages()
        self.assertEqual(pages["学院/index.md"], {"path": "/学院", "repoIds": ["split-a", "split-b"]})
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["split-a"])
        self.assertEqual(pages["公共/index.md"], {"path": "/公共", "repoIds": ["stable"]})
        self.assertTrue(all("retired" not in page["repoIds"] for page in pages.values()))
        self.assertTrue(all("topic" not in page["repoIds"] for name, page in pages.items() if name != "lessons/index.md"))

    def test_lessons_includes_only_current_managed_material_repositories(self):
        syncer.sync(self.root, self.registry)
        self.assertEqual(self.pages()["lessons/index.md"], {
            "path": "/lessons", "repoIds": ["split-a", "split-b", "stable", "topic"],
        })

    def test_later_generation_does_not_recursively_inherit_shared_repository_members(self):
        syncer.sync(self.root, self.registry)
        self.old_manifest.write_bytes(self.manifest.read_bytes())
        self.repositories[0] = repository("split-a", ["A"])
        self.repositories.append(repository("unrelated", ["C"]))
        self.route_rows[2] = route("C", "unrelated")
        self.write_registry()
        syncer.sync(self.root, self.registry)
        self.assertEqual(self.pages()["学院/index.md"]["repoIds"], ["split-a", "split-b"])
        self.assertEqual(self.pages()["学院/甲/index.md"]["repoIds"], ["split-a"])
        self.assertIn("unrelated", self.pages()["lessons/index.md"]["repoIds"])

    def test_idempotent_without_replacing_manifest_or_scope_evidence(self):
        unchanged = {path: path.read_bytes() for path in [self.old_manifest, self.manifest, self.routes, self.inputs]}
        syncer.sync(self.root, self.registry)
        first = self.output.read_bytes()
        timestamp = self.output.stat().st_mtime_ns
        syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), first)
        self.assertEqual(self.output.stat().st_mtime_ns, timestamp)
        for path, content in unchanged.items():
            self.assertEqual(path.read_bytes(), content)

    def test_missing_route_is_reported_without_erasing_the_old_scope_map(self):
        self.scopes["学院/甲/index.md"] = scope("/学院/甲", "NO-LONGER-ROUTED")
        self.write_scopes()
        before = self.output.read_bytes()
        with self.assertRaisesRegex(syncer.Invalid, "页面路由已失效"):
            syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), before)

    def test_unknown_scope_kind_does_not_become_an_empty_or_global_scope(self):
        self.scopes["学院/甲/index.md"]["kind"] = "typo"
        self.write_scopes()
        before = self.output.read_bytes()
        with self.assertRaisesRegex(syncer.Invalid, "未知页面范围类型"):
            syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), before)

    def test_missing_original_page_is_not_silently_dropped(self):
        del self.scopes["学院/甲/index.md"]
        self.write_scopes()
        with self.assertRaisesRegex(syncer.Invalid, "缺少现有手写页面"):
            syncer.sync(self.root, self.registry)

    def test_scope_edits_and_new_pages_do_not_expand_other_page_ranges(self):
        syncer.sync(self.root, self.registry)
        self.scopes["学院/甲/index.md"] = scope("/学院/甲", "B")
        self.scopes["新页/index.md"] = scope("/新页", "D")
        page = self.root / "新页/index.md"
        page.parent.mkdir()
        page.write_text('# New page\n\n<RepositoryResourcePage path="/新页" />\n', encoding="utf-8")
        self.write_scopes()
        result = syncer.sync(self.root, self.registry)
        self.assertEqual(result["changedPages"], 2)
        self.assertEqual(self.pages()["学院/甲/index.md"]["repoIds"], ["split-b"])
        self.assertEqual(self.pages()["新页/index.md"]["repoIds"], ["stable"])
        self.assertEqual(self.pages()["学院/index.md"]["repoIds"], ["split-a", "split-b"])

    def test_deleted_source_page_can_remove_its_scope(self):
        syncer.sync(self.root, self.registry)
        del self.scopes["学院/甲/index.md"]
        (self.root / "学院/甲/index.md").unlink()
        self.write_scopes()
        result = syncer.sync(self.root, self.registry)
        self.assertEqual(result["changedPages"], 1)
        self.assertNotIn("学院/甲/index.md", self.pages())
        self.assertEqual(self.pages()["学院/index.md"]["repoIds"], ["split-a", "split-b"])

    def test_renamed_page_requires_matching_resource_component_path_before_publish(self):
        syncer.sync(self.root, self.registry)
        before = self.output.read_bytes()
        self.scopes["学院/乙/index.md"] = {**self.scopes.pop("学院/甲/index.md"), "path": "/学院/乙"}
        target = self.root / "学院/乙/index.md"
        target.parent.mkdir()
        (self.root / "学院/甲/index.md").rename(target)
        self.write_scopes()
        with self.assertRaisesRegex(syncer.Invalid, "组件 path 与范围不一致"):
            syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), before)

        target.write_text(
            target.read_text(encoding="utf-8").replace('path="/学院/甲"', 'path="/学院/乙"'),
            encoding="utf-8",
        )
        result = syncer.sync(self.root, self.registry)
        self.assertEqual(result["changedPages"], 2)
        self.assertNotIn("学院/甲/index.md", self.pages())
        self.assertEqual(self.pages()["学院/乙/index.md"], {"path": "/学院/乙", "repoIds": ["split-a"]})

    def test_scope_without_source_page_cannot_publish_a_phantom_page(self):
        (self.root / "学院/甲/index.md").unlink()
        before = self.output.read_bytes()
        with self.assertRaisesRegex(syncer.Invalid, "源页面不存在"):
            syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), before)

    def test_missing_or_overridden_resource_component_cannot_publish_a_page_scope(self):
        before = self.output.read_bytes()
        for content in [
            "# Title without a resource component\n",
            '<!-- <RepositoryResourcePage path="/学院/甲" /> -->\n',
            '<RepositoryResourcePage path="/lessons" />\n',
            '<RepositoryResourcePage />\n',
            '<RepositoryResourcePage path="/学院/甲" :path="otherScope" />\n',
        ]:
            with self.subTest(content=content):
                (self.root / "学院/甲/index.md").write_text(content, encoding="utf-8")
                with self.assertRaisesRegex(syncer.Invalid, "资料组件"):
                    syncer.sync(self.root, self.registry)
                self.assertEqual(self.output.read_bytes(), before)

    def shard(self, values):
        content = json.dumps(values).encode("utf-8")
        digest = hashlib.sha256(content).hexdigest()
        path = self.registry / ".fireworks-json" / (digest + ".json")
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(content)
        return {"$fireworks_shards": 1, "kind": "array",
                "parts": [{"sha256": digest, "bytes": len(content)}]}, path

    def test_authoritative_sharded_inputs_are_resolved_without_rewriting_them(self):
        repositories, repository_part = self.shard(self.repositories)
        routes, route_part = self.shard(self.route_rows)
        write_json(self.manifest, {"repositories": repositories})
        write_json(self.routes, {"repository_routes": routes})
        before = {path: path.read_bytes() for path in [self.manifest, self.routes, repository_part, route_part]}
        syncer.sync(self.root, self.registry)
        self.assertEqual(self.pages()["学院/甲/index.md"]["repoIds"], ["split-a"])
        for path, content in before.items():
            self.assertEqual(path.read_bytes(), content)

    def test_tampered_route_shard_cannot_publish_a_page_map(self):
        routes, part = self.shard(self.route_rows)
        write_json(self.routes, {"repository_routes": routes})
        part.write_bytes(part.read_bytes().replace(b"split-a", b"split-x"))
        before = self.output.read_bytes()
        with self.assertRaisesRegex(syncer.Invalid, "分片内容校验失败"):
            syncer.sync(self.root, self.registry)
        self.assertEqual(self.output.read_bytes(), before)


class PublishedResourcePageScopesTest(unittest.TestCase):
    def test_scope_sources_exist_and_only_lessons_is_global(self):
        scopes = syncer.read_config(ROOT / syncer.SCOPES)["pages"]
        original = {name: page for name, page in scopes.items() if name != "lessons/index.md"}
        for name, page in original.items():
            self.assertEqual(page["kind"], "repository-routes", name)
            self.assertTrue((ROOT / name).is_file(), name)
        self.assertEqual(scopes["lessons/index.md"], {"path": "/lessons", "kind": "all-managed-material"})


    def test_published_scopes_resolve_to_current_registry_without_retired_ids(self):
        repositories = syncer.material_repositories(ROOT)
        routes = syncer.repository_routes(ROOT, repositories)
        scopes = syncer.read_config(ROOT / syncer.SCOPES)["pages"]
        published = syncer.read_config(ROOT / syncer.PAGE_MAP)["pages"]
        syncer.validate_page_sources(ROOT, published)
        self.assertEqual(published, syncer.resolve_pages(scopes, repositories, routes))
        self.assertEqual(set(published["lessons/index.md"]["repoIds"]), set(repositories))
        for name, page in published.items():
            self.assertTrue(page["repoIds"], name)
            self.assertTrue(set(page["repoIds"]) <= repositories.keys(), name)


if __name__ == "__main__":
    unittest.main()
