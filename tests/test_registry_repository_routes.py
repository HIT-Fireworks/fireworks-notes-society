import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).parents[1]


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


validator = load_module(
    "registry_validation",
    ROOT / "scripts" / "validate-registry.py",
)
publisher = load_module(
    "registry_publisher",
    ROOT / "scripts" / "publish-registry-cutover.py",
)
metadata_publisher = load_module(
    "course_cluster_metadata_publisher",
    ROOT / "scripts" / "publish-course-cluster-metadata.py",
)


class RegistryRepositoryRoutesTest(unittest.TestCase):
    def test_current_snapshot_uses_only_repository_routes(self):
        routes = json.loads(
            (ROOT / "config" / "repository-file-routes.v4.json").read_text(
                encoding="utf-8"
            )
        )
        topology = json.loads((ROOT / "config/repository-topology.v4.json").read_text(encoding="utf-8"))
        self.assertEqual(routes["generation"], topology["generation"])
        self.assertNotIn("files", routes)
        self.assertNotIn("course_code_routes", routes)
        self.assertNotIn("repository_heads", routes)
        self.assertEqual(
            {route["route_key"]: route["repo_id"] for route in routes["repository_routes"]
             if route["kind"] == "curriculum-course"},
            {code: repo_id for repo_id, repo in topology["repositories"].items()
             for code in repo.get("course_codes", [])},
        )
        self.assertTrue(
            all(
                set(route) == {"kind", "physical_repository_id", "repo_id", "route_key"}
                for route in routes["repository_routes"]
            )
        )
        for route in routes["repository_routes"]:
            if route["kind"] == "special-topic":
                self.assertIn(topology["repositories"][route["repo_id"]]["repo_type"], {"shared", "competition"})

    def test_current_snapshot_does_not_persist_old_algorithm_provenance(self):
        manifest = json.loads(
            (ROOT / "data" / "repository-manifest.no-collection.v4.json").read_text(
                encoding="utf-8"
            )
        )
        routes = json.loads(
            (ROOT / "config" / "repository-file-routes.v4.json").read_text(
                encoding="utf-8"
            )
        )
        topology = json.loads(
            (ROOT / "config" / "repository-topology.v4.json").read_text(
                encoding="utf-8"
            )
        )
        self.assertNotIn("course_cluster_overrides", manifest.get("sources", {}))
        self.assertNotIn("source_course_cluster_overrides_sha256", routes)
        self.assertNotIn("source_course_cluster_overrides_sha256", topology)

    def test_registry_validator_accepts_repository_route_snapshot(self):
        result = validator.validate(ROOT)
        self.assertTrue(result["valid"])
        manifest = validator.Store(ROOT / "data/repository-manifest.no-collection.v4.json").object()
        self.assertEqual(result["course_descriptor_count"], manifest["summary"]["course_descriptor_count"])
        self.assertEqual(result["repository_count"], manifest["summary"]["repository_count"])


    def test_publisher_recovers_when_push_completed_before_receipt(self):
        receipt = {
            "snapshot_sha256": "a" * 64,
            "parent": "b" * 40,
            "head": "c" * 40,
            "status": "prepared",
        }
        recovered = publisher.reconcile_receipt(receipt, "a" * 64, "c" * 40)
        self.assertEqual(recovered["status"], "completed")
        self.assertIn("published_at", recovered)
        self.assertEqual(receipt["status"], "prepared")

    def test_metadata_publisher_derives_all_affected_repositories(self):
        baseline = {"repositories": {
            "CHANGED-CODES": {"course_codes": ["C001"], "display_name": "课程甲"},
            "CHANGED-NAME": {"course_codes": ["C002"], "display_name": "旧名称"},
            "UNCHANGED": {"course_codes": ["C003"], "display_name": "课程丙"},
            "REMOVED": {"course_codes": ["C004"], "display_name": "旧仓库"},
        }}
        current = {"repositories": {
            "CHANGED-CODES": {"course_codes": ["C001", "C004"], "display_name": "课程甲"},
            "CHANGED-NAME": {"course_codes": ["C002"], "display_name": "新名称"},
            "UNCHANGED": baseline["repositories"]["UNCHANGED"],
            "ADDED": {"course_codes": ["C005"], "display_name": "新仓库"},
        }}
        self.assertEqual(
            metadata_publisher.affected_repository_ids(baseline, current),
            ["ADDED", "CHANGED-CODES", "CHANGED-NAME"],
        )

    def test_metadata_identity_ignores_registry_only_commits(self):
        plan = {
            "generation": 6,
            "baseline_ref": "a" * 40,
            "registry_head": "b" * 40,
            "repositories": {
                "COURSE": {
                    "repo_id": "COURSE",
                    "course_code_count": 1,
                    "description": "课程｜AA{100=课程 A}",
                    "readme_blob_sha1": "c" * 40,
                },
            },
        }
        identity = metadata_publisher.plan_identity(plan)
        plan["registry_head"] = "d" * 40
        self.assertEqual(metadata_publisher.plan_identity(plan), identity)
        plan["repositories"]["COURSE"]["readme_blob_sha1"] = "e" * 40
        self.assertNotEqual(metadata_publisher.plan_identity(plan), identity)


if __name__ == "__main__":
    unittest.main()
