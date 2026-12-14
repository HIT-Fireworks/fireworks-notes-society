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


def classification():
    return {
        "schema_version": 1,
        "input_digest": "1" * 64,
        "ruleset_digest": "2" * 64,
        "generator_version": "fixture-generator-v1",
        "taxonomy_version": "fixture-taxonomy-v1",
        "gate": {"status": "pass", "reasons": [], "approval_refs": []},
    }


def plan_traits():
    return {
        **{field: {"value": None, "status": "unknown", "rule_id": None, "evidence_refs": [], "scope": {}}
           for field in ("program_kind", "degree_path", "cooperation", "student_population", "special_tracks", "teaching_languages")},
        "contexts": [], "organization_context": {},
    }


def write_report(root, metadata):
    (root / sync.CLASSIFICATION_REPORT).write_bytes(encode({
        "schema_version": 1,
        "input": {"candidate_input_sha256": metadata["input_digest"]},
        "ruleset": {"after_digest": metadata["ruleset_digest"]},
        "gate": metadata["gate"],
    }))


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
            "course_attributes": {"display_badges": []},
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
        "classification": classification(),
        "repositories": shard(root, list(repositories.values())),
        "course_descriptors": shard(root, descriptors),
        "curriculum_plans": [{"plan_id": "plan", "metadata_path": "curriculum/plans/plan.json", "plan_traits": plan_traits()}],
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
    write_report(root, manifest["classification"])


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
        (self.site / sync.PROVENANCE).write_bytes(encode({
            "schemaVersion": 1, "repository": sync.REPOSITORY,
            "commit": self.previous_commit, "generation": 6,
            "inputs": {target: hashlib.sha256((self.site / target).read_bytes()).hexdigest()
                       for target in sync.INPUTS.values()},
        }))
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

    def test_prunes_only_retired_shards_after_successful_publication(self):
        sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        directory = self.site / "data/.fireworks-json"
        retired = shard(self.site / "data", ["retired"])['parts'][0]['sha256']
        stale = directory / f"{retired}.json"
        note = directory / "notes.json"
        note.write_text("[]")
        unrelated = directory / ("a" * 64 + ".json")
        unrelated.write_text("not a snapshot")
        link = directory / ("b" * 64 + ".json")
        link.symlink_to(note)

        result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(result["changedPaths"], [stale.relative_to(self.site).as_posix()])
        self.assertFalse(stale.exists())
        self.assertEqual(note.read_text(), "[]")
        self.assertEqual(unrelated.read_text(), "not a snapshot")
        self.assertTrue(link.is_symlink())
        self.assertTrue(sync.validation.validate(self.site)["valid"])
        self.assertFalse(sync.sync_snapshot(self.site, self.registry, self.commit_sha)["changed"])

    def test_imports_complete_nested_snapshot_before_replacing_bindings_and_is_stable(self):
        old_manifest = (self.site / sync.INPUTS["repository-manifest.json"]).read_bytes()
        retired = json.loads(old_manifest)["course_descriptors"]["parts"][0]["sha256"]
        old_shard = self.site / "data/.fireworks-json" / f"{retired}.json"

        def scopes(root, registry_root):
            self.assertEqual((root / sync.INPUTS["repository-manifest.json"]).read_bytes(), old_manifest)
            self.assertTrue(old_shard.is_file())
            for name in sync.PAGE_SCOPES:
                (root / name).write_bytes(encode({"course": "C001", "repo": "COURSE-B"}))

        with patch.object(sync, "sync_page_scopes", side_effect=scopes):
            result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertTrue(result["changed"])
        self.assertFalse(old_shard.exists())
        self.assertIn(old_shard.relative_to(self.site).as_posix(), result["changedPaths"])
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
        self.assertFalse((self.site / sync.CLASSIFICATION_REPORT).exists())
        before = self.site_files()
        mtimes = {name: (self.site / name).stat().st_mtime_ns for name in before}
        with patch.object(sync, "sync_page_scopes"):
            repeated = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertFalse(repeated["changed"])
        self.assertEqual(repeated["changedPaths"], [])
        self.assertEqual(self.site_files(), before)
        self.assertEqual({name: (self.site / name).stat().st_mtime_ns for name in before}, mtimes)

    def test_source_root_changes_cannot_change_the_pinned_validation_view(self):
        expected = {source: (self.registry / source).read_bytes() for source in sync.INPUTS}
        read_report = sync.pinned_classification_report

        def replace_worktree(registry_root, commit):
            report = read_report(registry_root, commit)
            snapshot(self.registry, 8)
            return report

        with patch.object(sync, "pinned_classification_report", side_effect=replace_worktree):
            result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(result["source"]["generation"], 7)
        for source, target in sync.INPUTS.items():
            self.assertEqual((self.site / target).read_bytes(), expected[source])
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["COURSE-B"])
        self.assertTrue(sync.validation.validate(self.site, require_classification=True)["valid"])

    def test_source_changes_after_validation_cannot_change_scopes_or_copied_shards(self):
        manifest = json.loads((self.registry / "repository-manifest.json").read_bytes())
        digest = manifest["course_descriptors"]["parts"][0]["sha256"]
        descriptor = self.registry / ".fireworks-json" / f"{digest}.json"
        expected = descriptor.read_bytes()
        resolve_scopes = sync.sync_page_scopes

        def replace_worktree(root, snapshot_root):
            snapshot(self.registry, 8)
            descriptor.write_bytes(b"[]\n")
            resolve_scopes(root, snapshot_root)

        with patch.object(sync, "sync_page_scopes", side_effect=replace_worktree):
            result = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(result["source"]["commit"], self.commit_sha)
        self.assertEqual((self.site / "data/.fireworks-json" / f"{digest}.json").read_bytes(), expected)
        pages = json.loads((self.site / sync.PAGE_SCOPES[0]).read_bytes())["pages"]
        self.assertEqual(pages["学院/甲/index.md"]["repoIds"], ["COURSE-B"])
        self.assertTrue(sync.validation.validate(self.site, require_classification=True)["valid"])

    def assert_rejected_without_site_changes(self, ref=None):
        before = self.site_files()
        with patch.object(sync, "sync_page_scopes") as scopes:
            with self.assertRaises((sync.validation.Invalid, RuntimeError)):
                sync.sync_snapshot(self.site, self.registry, ref or self.commit_sha)
            scopes.assert_not_called()
        self.assertEqual(self.site_files(), before)

    def catalog_snapshot(self):
        store = sync.validation.Store(self.registry / 'repository-manifest.json')
        manifest = store.expand(store.raw)
        course = {'course_code': 'CAT003', 'course_name': '课程甲', 'descriptor_id': 'course-code:CAT003',
                  'resource_status': 'pending_resources'}
        manifest['course_descriptors'].append({
            **course, 'record_ids': ['catalog'], 'metadata_path': 'curriculum/descriptors/CAT003.json',
            'course_attributes': {'display_badges': []},
        })
        manifest['curriculum_records'].extend([
            {**course, 'record_id': 'catalog', 'source_plan': 'plan', 'identity_status': 'coded',
             'status': 'pending-resources', 'metadata_path': 'curriculum/records/catalog.json'},
            {'record_id': 'event', 'source_plan': 'plan', 'record_kind': 'schedule', 'status': 'schedule',
             'identity_status': 'schedule', 'source_course_code': 'RAW-EVENT', 'course_name': '考试周',
             'course_code': None, 'metadata_path': 'curriculum/records/event.json'},
            {'record_id': 'requirement', 'source_plan': 'plan', 'course_code': '',
             'metadata_path': 'curriculum/records/requirement.json'},
        ])
        indexes = manifest['curriculum_metadata_indexes']
        indexes['by_plan']['plan'].extend(['catalog', 'event', 'requirement'])
        indexes['pending_course_code'].append('requirement')
        manifest['summary'].update(course_descriptor_count=3, curriculum_record_count=5,
                                   curriculum_metadata_record_count=5)
        return manifest

    def test_pending_course_and_schedule_sync_without_creating_routes(self):
        manifest = self.catalog_snapshot()
        (self.registry / 'repository-manifest.json').write_bytes(encode(manifest))
        result = sync.sync_snapshot(self.site, self.registry, self.commit())
        validated = result['validation']
        self.assertEqual((validated['course_descriptor_count'], validated['coded_records'],
                          validated['pending_resources'], validated['schedule_records'],
                          validated['uncoded_records'], validated['repository_route_count']), (3, 3, 1, 1, 1, 2))
        self.assertEqual(sync.validation.validate(self.site)['repository_count'], 2)

    def test_rejects_ambiguous_catalog_or_calendar_ownership_before_sync(self):
        for key in ('missing-status', 'mixed-owner', 'descriptor-repo', 'record-repo', 'wrong-descriptor',
                    'missing-record-status', 'event-code', 'event-repo', 'event-in-pending', 'event-in-descriptor'):
            with self.subTest(key=key):
                manifest = self.catalog_snapshot()
                descriptor = manifest['course_descriptors'][-1]
                record, event = manifest['curriculum_records'][2:4]
                if key == 'missing-status':
                    del descriptor['resource_status']
                elif key == 'mixed-owner':
                    manifest['course_descriptors'][0]['resource_status'] = 'pending_resources'
                elif key == 'descriptor-repo':
                    descriptor['physical_repository_id'] = 'physical-COURSE-A'
                elif key == 'record-repo':
                    record['attachment_repo_id'] = 'COURSE-A'
                elif key == 'wrong-descriptor':
                    record['descriptor_id'] = 'course-code:C001'
                elif key == 'missing-record-status':
                    del record['resource_status']
                elif key == 'event-code':
                    event['course_code'] = 'RAW-EVENT'
                elif key == 'event-repo':
                    event['repo_id'] = 'COURSE-B'
                elif key == 'event-in-pending':
                    manifest['curriculum_metadata_indexes']['pending_course_code'].append('event')
                else:
                    descriptor['record_ids'].append('event')
                (self.registry / 'repository-manifest.json').write_bytes(encode(manifest))
                self.assert_rejected_without_site_changes(self.commit())

    def test_rejects_missing_or_unsupported_classification_before_any_site_write(self):
        path = self.registry / "repository-manifest.json"
        for value in (None, {}, {**classification(), "schema_version": 2},
                      {**classification(), "schema_version": True}, {**classification(), "schema_version": "1"}):
            with self.subTest(classification=value):
                manifest = json.loads(path.read_bytes())
                if value is None:
                    manifest.pop("classification")
                else:
                    manifest["classification"] = value
                path.write_bytes(encode(manifest))
                self.commit_sha = self.commit()
                self.assert_rejected_without_site_changes()

    def test_rejects_nonpass_gates_and_invalid_classification_metadata(self):
        path = self.registry / "repository-manifest.json"
        invalid = [("gate", {"status": status, "reasons": [], "approval_refs": []})
                   for status in ("review_required", "blocked", "PASS", None)]
        invalid += [(field, value) for field in ("input_digest", "ruleset_digest")
                    for value in (None, "A" * 64, "a" * 63, "g" * 64, "a" * 64 + "\n", 64)]
        invalid += [(field, value) for field in ("generator_version", "taxonomy_version")
                    for value in (None, "", " \t\n", 1)]
        for field, value in invalid:
            with self.subTest(field=field, value=value):
                manifest = json.loads(path.read_bytes())
                manifest["classification"] = {**classification(), field: value}
                path.write_bytes(encode(manifest))
                self.commit_sha = self.commit()
                self.assert_rejected_without_site_changes()

    def test_rejects_missing_or_malformed_course_and_plan_projections(self):
        path = self.registry / "repository-manifest.json"
        store = sync.validation.Store(path)
        baseline = store.expand(store.raw)
        invalid = [("course", None), ("course", {}), ("course", {"display_badges": None}),
                   ("course", {"display_badges": {}}), ("plan", None), ("plan", {})]
        for field in ("program_kind", "degree_path", "cooperation", "student_population", "special_tracks", "teaching_languages"):
            for trait in ({"value": None}, {"status": "unknown"}, {"status": "unknown", "value": 1},
                          {"status": "unsupported", "value": None}, {"status": [], "value": None}):
                invalid.append(("plan", {**plan_traits(), field: trait}))
        for kind, value in invalid:
            with self.subTest(kind=kind, value=value):
                manifest = json.loads(encode(baseline))
                collection, field = ("course_descriptors", "course_attributes") if kind == "course" else ("curriculum_plans", "plan_traits")
                if value is None:
                    manifest[collection][0].pop(field)
                else:
                    manifest[collection][0][field] = value
                path.write_bytes(encode(manifest))
                self.commit_sha = self.commit()
                self.assert_rejected_without_site_changes()

    def test_rejects_malformed_or_reordered_badges(self):
        path = self.registry / "repository-manifest.json"
        store = sync.validation.Store(path)
        baseline = store.expand(store.raw)
        badge = {"id": "fixture-badge", "label": "辅修", "hint": "Fixture evidence", "order": 10, "evidence_refs": []}
        invalid = [[{key: value for key, value in badge.items() if key != field}] for field in badge]
        invalid += [[{**badge, field: value}] for field, value in (
            ("id", ""), ("id", " \t\n"), ("label", "辅"), ("label", "课程属性名称"), ("label", "AB"),
            ("hint", 1), ("order", True), ("order", "10"), ("evidence_refs", [1]),
        )]
        invalid += [[badge, badge], [badge, {**badge, "id": "same-label"}],
                    [badge, {**badge, "id": "earlier", "label": "必修", "order": 5}]]
        for badges in invalid:
            with self.subTest(badges=badges):
                manifest = json.loads(encode(baseline))
                manifest["course_descriptors"][0]["course_attributes"]["display_badges"] = badges
                path.write_bytes(encode(manifest))
                self.commit_sha = self.commit()
                self.assert_rejected_without_site_changes()

    def test_imports_badge_with_explicit_null_hint(self):
        path = self.registry / "repository-manifest.json"
        manifest = json.loads(path.read_bytes())
        store = sync.validation.Store(path)
        descriptors = store.expand(manifest["course_descriptors"])
        badge = {"id": "fixture-required", "label": "必修", "hint": None,
                 "order": 10, "evidence_refs": ["fixture-evidence"]}
        descriptors[0]["course_attributes"]["display_badges"] = [badge]
        manifest["course_descriptors"] = shard(self.registry, descriptors)
        path.write_bytes(encode(manifest))
        sync.sync_snapshot(self.site, self.registry, self.commit())
        imported = sync.validation.Store(self.site / sync.INPUTS["repository-manifest.json"])
        imported_descriptors = imported.expand(imported.raw["course_descriptors"])
        self.assertEqual(imported_descriptors[0]["course_attributes"]["display_badges"], [badge])

    def test_rejects_missing_pinned_drift_report(self):
        (self.registry / sync.CLASSIFICATION_REPORT).unlink()
        self.commit_sha = self.commit()
        self.assert_rejected_without_site_changes()

    def test_rejects_invalid_or_mismatched_pinned_drift_report(self):
        path = self.registry / sync.CLASSIFICATION_REPORT
        valid = path.read_bytes()
        invalid = [("gate", "status", "review_required"), ("gate", "status", "blocked")]
        invalid += [(section, field, value)
                    for section, field in (("input", "candidate_input_sha256"), ("ruleset", "after_digest"))
                    for value in (None, "f" * 64, "A" * 64, "a" * 63)]
        for section, field, value in invalid:
            with self.subTest(section=section, field=field, value=value):
                report = json.loads(valid)
                report[section][field] = value
                path.write_bytes(encode(report))
                self.commit_sha = self.commit()
                # A repaired worktree must not approve the rejected Git blob.
                path.write_bytes(valid)
                self.assert_rejected_without_site_changes()

    def test_uses_pinned_report_even_if_worktree_report_is_missing_or_modified(self):
        path = self.registry / sync.CLASSIFICATION_REPORT
        path.write_bytes(encode({"gate": {"status": "blocked"}}))
        with patch.object(sync, "sync_page_scopes"):
            imported = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
            path.unlink()
            repeated = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        self.assertEqual(imported["source"]["commit"], self.commit_sha)
        self.assertFalse(repeated["changed"])

    def test_rejects_uncommitted_classification_evidence_shard(self):
        path = self.registry / "repository-manifest.json"
        manifest = json.loads(path.read_bytes())
        reference = shard(self.registry, {"fixture-evidence": {"source_plan": "plan"}})
        manifest["classification"]["evidence_index"] = reference
        path.write_bytes(encode(manifest))
        self.commit()
        digest = reference["parts"][0]["sha256"]
        self.git("rm", "--cached", "--", f".fireworks-json/{digest}.json")
        self.git("commit", "--quiet", "-m", "Fixture with uncommitted classification evidence")
        self.commit_sha = self.git("rev-parse", "HEAD")
        self.assert_rejected_without_site_changes()

    def test_classification_only_changes_replace_source_without_repository_changes(self):
        before = sync.sync_snapshot(self.site, self.registry, self.commit_sha)
        unchanged = {name: (self.site / name).read_bytes()
                     for name in (*sync.PAGE_SCOPES, *list(sync.INPUTS.values())[1:])}
        path = self.registry / "repository-manifest.json"
        for change in ("rules", "attributes"):
            with self.subTest(change=change):
                manifest = json.loads(path.read_bytes())
                if change == "rules":
                    manifest["classification"]["ruleset_digest"] = "3" * 64
                    write_report(self.registry, manifest["classification"])
                else:
                    store = sync.validation.Store(path)
                    descriptors = store.expand(manifest["course_descriptors"])
                    descriptors[0]["course_attributes"]["display_badges"] = [{
                        "id": "fixture-approved", "label": "辅修", "hint": "Fixture evidence",
                        "order": 10, "evidence_refs": ["fixture-evidence"],
                    }]
                    manifest["course_descriptors"] = shard(self.registry, descriptors)
                path.write_bytes(encode(manifest))
                updated = sync.sync_snapshot(self.site, self.registry, self.commit())
                manifest_input = sync.INPUTS["repository-manifest.json"]
                self.assertTrue(updated["changed"])
                self.assertNotEqual(updated["source"]["inputs"][manifest_input], before["source"]["inputs"][manifest_input])
                self.assertEqual(updated["source"]["generation"], before["source"]["generation"])
                self.assertEqual({name: (self.site / name).read_bytes() for name in unchanged}, unchanged)
                self.assertEqual(set(updated["source"]["inputs"]), set(sync.INPUTS.values()))
                before = updated
        store = sync.validation.Store(self.site / sync.INPUTS["repository-manifest.json"])
        manifest = store.expand(store.raw)
        self.assertEqual(manifest["classification"]["ruleset_digest"], "3" * 64)
        self.assertEqual(manifest["course_descriptors"][0]["course_attributes"]["display_badges"][0]["label"], "辅修")

    def test_legacy_helper_validation_does_not_bypass_production_gate(self):
        path = self.registry / "repository-manifest.json"
        manifest = json.loads(path.read_bytes())
        del manifest["classification"]
        path.write_bytes(encode(manifest))
        self.assertTrue(sync.validation.validate(self.registry)["valid"])
        self.commit_sha = self.commit()
        self.assert_rejected_without_site_changes()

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
