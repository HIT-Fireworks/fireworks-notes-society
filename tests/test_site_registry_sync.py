import hashlib
import importlib.util
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location(
    "site_registry_sync", ROOT / "scripts/sync-site-registry.py"
)
assert spec and spec.loader
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True) + "\n").encode()


def shard(root, value):
    content = encode(value)
    digest = hashlib.sha256(content).hexdigest()
    directory = root / ".fireworks-json"
    directory.mkdir(exist_ok=True)
    (directory / f"{digest}.json").write_bytes(content)
    return {
        "$fireworks_shards": 1,
        "kind": "object" if isinstance(value, dict) else "array",
        "parts": [{"bytes": len(content), "sha256": digest}],
    }


def snapshot(root, generation, swapped=False, bindings=None):
    if bindings is None:
        bindings = {"C001": "COURSE-B" if swapped else "COURSE-A",
                    "C002": "COURSE-A" if swapped else "COURSE-B"}
    repositories = {
        repo: {"repo_id": repo, "repo_type": "course", "status": "current", "physical_repository_id": f"physical-{repo}",
               "course_codes": [code for code, owner in bindings.items() if owner == repo]}
        for repo in sorted(set(bindings.values()))
    }
    descriptors, records, routes = [], [], []
    for code, repo in bindings.items():
        record = f"record-{code}"
        physical = repositories[repo]["physical_repository_id"]
        descriptors.append({
            "course_code": code, "repo_id": repo, "physical_repository_id": physical,
            "metadata_path": f"curriculum/descriptors/{code}.json",
            "record_ids": shard(root, [record]),
        })
        records.append({
            "record_id": record, "source_plan": "plan", "course_code": code,
            "repo_id": repo, "physical_repository_id": physical,
            "metadata_path": f"curriculum/records/{record}.json",
        })
        routes.append({"kind": "curriculum-course", "route_key": code, "repo_id": repo,
                       "physical_repository_id": physical})
    manifest = {
        "schema_version": 2,
        "repositories": shard(root, list(repositories.values())),
        "course_descriptors": shard(root, descriptors),
        "curriculum_plans": [{"plan_id": "plan", "metadata_path": "curriculum/plans/plan.json"}],
        "curriculum_records": shard(root, records),
        "curriculum_metadata_indexes": shard(root, {
            "by_plan": {"plan": shard(root, [record["record_id"] for record in records])},
            "pending_course_code": [],
        }),
        "policy": {"resource_layout": {"categories": ["笔记"], "allow_new_root_categories": False}},
        "summary": {"repository_count": len(repositories), "course_descriptor_count": len(bindings),
                    "curriculum_record_count": len(records), "curriculum_metadata_plan_count": 1,
                    "curriculum_metadata_record_count": len(records)},
    }
    topology = {"schema_version": 4, "generation": generation, "repositories": shard(root, repositories)}
    routing = {"schema_version": 4, "generation": generation, "repository_routes": shard(root, routes)}
    for name, value in zip(sync.INPUTS, (manifest, topology, routing)):
        (root / name).write_bytes(encode(value))


class SiteRegistrySyncTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.registry = self.root / "registry"
        self.site = self.root / "site"
        self.registry.mkdir()
        self.site.mkdir()
        snapshot(self.registry, 6)
        self.git("init", "--quiet", "--initial-branch=main")
        self.previous_commit = self.commit()
        for source, target in sync.INPUTS.items():
            destination = self.site / target
            destination.parent.mkdir(exist_ok=True)
            shutil.copyfile(self.registry / source, destination)
        for directory in ("data", "config"):
            shutil.copytree(self.registry / ".fireworks-json", self.site / directory / ".fireworks-json")
        snapshot(self.registry, 7, swapped=True)
        # Unreferenced content is deliberately not part of the imported snapshot.
        self.unused = shard(self.registry, {"not_a_site_input": True})["parts"][0]["sha256"]
        self.commit_sha = self.commit()
        self.scopes = {
            "学院/index.md": {"path": "/学院", "kind": "repository-routes", "routeKeys": {"curriculum-course": ["C001", "C002"]}},
            "学院/甲/index.md": {"path": "/学院/甲", "kind": "repository-routes", "routeKeys": {"curriculum-course": ["C001"]}},
            "lessons/index.md": {"path": "/lessons", "kind": "all-managed-material"},
        }
        (self.site / sync.PAGE_SCOPES[1]).write_bytes(encode({"schemaVersion": 1, "pages": self.scopes}))
        (self.site / sync.PAGE_SCOPES[0]).write_bytes(encode({"schemaVersion": 1, "pages": {
            "学院/index.md": {"path": "/学院", "repoIds": ["COURSE-A", "COURSE-B"]},
            "学院/甲/index.md": {"path": "/学院/甲", "repoIds": ["COURSE-A"]},
        }}))
        for name in self.scopes:
            page = self.site / name
            page.parent.mkdir(parents=True, exist_ok=True)
            page.write_text(
                f'# Fixture page\n\n<RepositoryResourcePage path="{self.scopes[name]["path"]}" />\n',
                encoding="utf-8",
            )

    def git(self, *args):
        return subprocess.run(
            ["git", "-C", str(self.registry), "-c", "user.name=Registry fixture",
             "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", *args],
            env=sync.git_environment(), check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ).stdout.decode().strip()

    def commit(self):
        self.git("add", "--", ".")
        self.git("commit", "--quiet", "-m", "Fixture snapshot")
        return self.git("rev-parse", "HEAD")

    def site_files(self):
        return {path.relative_to(self.site).as_posix(): path.read_bytes()
                for path in self.site.rglob("*") if path.is_file()}

    def test_imports_complete_nested_snapshot_before_replacing_bindings_and_is_stable(self):
        old_manifest = (self.site / sync.INPUTS["repository-manifest.json"]).read_bytes()

        def scopes(root, registry_root):
            self.assertEqual((root / sync.INPUTS["repository-manifest.json"]).read_bytes(), old_manifest)
            self.assertEqual(registry_root, self.registry)
            for name in sync.PAGE_SCOPES:
                (root / name).write_bytes(encode({"course": "C001", "repo": "COURSE-B"}))

        with patch.object(sync, "sync_page_scopes", side_effect=scopes):
            result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertTrue(result["changed"])
        self.assertEqual(result["source"]["commit"], self.commit_sha)
        self.assertEqual(result["source"]["generation"], 7)
        for source, target in sync.INPUTS.items():
            self.assertEqual((self.site / target).read_bytes(), (self.registry / source).read_bytes())
            self.assertEqual(result["source"]["inputs"][target], hashlib.sha256((self.site / target).read_bytes()).hexdigest())
            source_store = sync.validation.Store(self.registry / source)
            source_store.verify()
            for dependency in source_store.dependencies - {source_store.path}:
                copied = self.site / Path(target).parent / dependency.relative_to(self.registry)
                self.assertEqual(copied.read_bytes(), dependency.read_bytes())
        for directory in ("data", "config"):
            self.assertFalse((self.site / directory / ".fireworks-json" / f"{self.unused}.json").exists())
        manifest_store = sync.validation.Store(self.site / sync.INPUTS["repository-manifest.json"])
        manifest = manifest_store.expand(manifest_store.raw)
        self.assertEqual({item["course_code"]: item["repo_id"] for item in manifest["course_descriptors"]},
                         {"C001": "COURSE-B", "C002": "COURSE-A"})
        self.assertTrue(sync.validation.validate(self.site)["valid"])
        receipt = json.loads((self.site / sync.PROVENANCE).read_bytes())
        self.assertEqual(receipt, result["source"])
        before = self.site_files()
        mtimes = {name: (self.site / name).stat().st_mtime_ns for name in before}
        with patch.object(sync, "sync_page_scopes"):
            repeated = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertFalse(repeated["changed"])
        self.assertEqual(repeated["changedPaths"], [])
        self.assertEqual(self.site_files(), before)
        self.assertEqual({name: (self.site / name).stat().st_mtime_ns for name in before}, mtimes)

    def assert_rejected_without_site_changes(self, ref=None):
        before = self.site_files()
        with patch.object(sync, "sync_page_scopes") as scopes:
            with self.assertRaises((sync.validation.Invalid, RuntimeError)):
                sync.sync_snapshot(self.site, self.registry, ref or self.commit_sha)
            scopes.assert_not_called()
        self.assertEqual(self.site_files(), before)

    def test_rejects_corrupt_nested_shard_before_scope_changes(self):
        manifest = json.loads((self.registry / "repository-manifest.json").read_bytes())
        descriptor_part = manifest["course_descriptors"]["parts"][0]["sha256"]
        descriptors = json.loads((self.registry / ".fireworks-json" / f"{descriptor_part}.json").read_bytes())
        nested = descriptors[0]["record_ids"]["parts"][0]["sha256"]
        (self.registry / ".fireworks-json" / f"{nested}.json").write_bytes(b"[]\n")
        self.assert_rejected_without_site_changes()

    def test_rejects_nested_dependency_present_only_in_worktree(self):
        manifest = json.loads((self.registry / "repository-manifest.json").read_bytes())
        descriptor_part = manifest["course_descriptors"]["parts"][0]["sha256"]
        descriptors = json.loads((self.registry / ".fireworks-json" / f"{descriptor_part}.json").read_bytes())
        nested = descriptors[0]["record_ids"]["parts"][0]["sha256"]
        self.git("rm", "--cached", "--", f".fireworks-json/{nested}.json")
        self.git("commit", "--quiet", "-m", "Fixture with missing committed dependency")
        self.commit_sha = self.git("rev-parse", "HEAD")
        self.assert_rejected_without_site_changes()

    def test_rejects_committed_shard_bytes_different_from_valid_worktree(self):
        manifest = json.loads((self.registry / "repository-manifest.json").read_bytes())
        digest = manifest["course_descriptors"]["parts"][0]["sha256"]
        source = self.registry / ".fireworks-json" / f"{digest}.json"
        valid_content = source.read_bytes()
        source.write_bytes(b"[]\n")
        self.commit_sha = self.commit()
        source.write_bytes(valid_content)
        self.assert_rejected_without_site_changes()

    def test_rejects_semantically_invalid_committed_snapshot(self):
        path = self.registry / "repository-file-routes.v4.json"
        routes = json.loads(path.read_bytes())
        routes["generation"] = 8
        path.write_bytes(encode(routes))
        self.commit_sha = self.commit()
        self.assert_rejected_without_site_changes()

    def test_rejects_working_copy_not_matching_pinned_commit(self):
        path = self.registry / "repository-topology.v4.json"
        topology = json.loads(path.read_bytes())
        topology["generation"] = 8
        path.write_bytes(encode(topology))
        self.assert_rejected_without_site_changes()

    def test_rejects_different_checkout_head(self):
        self.assert_rejected_without_site_changes(self.previous_commit)

    def test_rejects_immutable_destination_collision_before_scope_changes(self):
        manifest = json.loads((self.registry / "repository-manifest.json").read_bytes())
        digest = manifest["course_descriptors"]["parts"][0]["sha256"]
        target = self.site / "data/.fireworks-json" / f"{digest}.json"
        target.write_bytes(b"[]\n")
        self.assert_rejected_without_site_changes()

    def test_acquires_requested_commit_not_latest_branch(self):
        destination = self.root / "checkout"
        destination.mkdir()
        with patch.object(sync, "REMOTE", str(self.registry)):
            commit = sync.checkout_registry(destination, self.previous_commit)
        self.assertEqual(commit, self.previous_commit)
        self.assertEqual(sync.resolve_commit(destination, "HEAD"), self.previous_commit)
        self.assertEqual(json.loads((destination / "repository-topology.v4.json").read_bytes())["generation"], 6)
        store = sync.validation.Store(destination / "repository-manifest.json")
        manifest = store.expand(store.raw)
        self.assertEqual({item["course_code"]: item["repo_id"] for item in manifest["course_descriptors"]},
                         {"C001": "COURSE-A", "C002": "COURSE-B"})

    def test_scope_failure_does_not_replace_snapshot(self):
        before = self.site_files()
        with patch.object(sync, "sync_page_scopes", side_effect=subprocess.CalledProcessError(1, "scope helper")):
            with self.assertRaises(subprocess.CalledProcessError):
                sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(self.site_files(), before)

    def test_real_page_sync_tracks_course_moves_repository_removal_and_splits(self):
        sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["COURSE-B"])

        snapshot(self.registry, 8, bindings={"C001": "COURSE-C", "C002": "COURSE-C"})
        merged = sync.sync_snapshot(self.site, self.registry, self.commit())
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/index.md"]["repoIds"], ["COURSE-C"])
        self.assertEqual(pages["lessons/index.md"]["repoIds"], ["COURSE-C"])
        self.assertEqual(merged["source"]["generation"], 8)

        snapshot(self.registry, 9, bindings={"C001": "COURSE-D", "C002": "COURSE-E", "C003": "COURSE-F"})
        split = sync.sync_snapshot(self.site, self.registry, self.commit())
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/index.md"]["repoIds"], ["COURSE-D", "COURSE-E"])
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["COURSE-D"])
        self.assertEqual(pages["lessons/index.md"]["repoIds"], ["COURSE-D", "COURSE-E", "COURSE-F"])
        self.assertTrue(sync.validation.validate(self.site)["valid"])
        self.assertEqual(split["source"]["generation"], 9)

    def test_scope_only_edit_is_reported_with_unchanged_registry_commit(self):
        sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.scopes["学院/甲/index.md"]["routeKeys"]["curriculum-course"] = ["C002"]
        (self.site / sync.PAGE_SCOPES[1]).write_bytes(encode({"schemaVersion": 1, "pages": self.scopes}))
        result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(result["changedPaths"], [sync.PAGE_SCOPES[0]])
        self.assertEqual(result["source"]["commit"], self.commit_sha)
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["COURSE-A"])


if __name__ == "__main__":
    unittest.main()
