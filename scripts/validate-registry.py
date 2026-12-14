#!/usr/bin/env python3
"""低内存核验直接归仓 Registry、教学计划索引及资料分类。"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

MARKER = '$fireworks_shards'
GROUP_FIELDS = {'resource_groups', 'resource_group_id', 'member_resource_group_ids', 'component_id'}
FORBIDDEN_ROUTE_FIELDS = {"files", "course_code_routes", "repository_heads", "inventory_complete_repositories", "unresolved_repository_heads"}
LEGACY_ALGORITHM_FIELDS = {"course_cluster_overrides", "source_course_cluster_overrides_sha256"}
FORBIDDEN_SUMMARY_FIELDS = {"material_file_count", "material_bytes", "material_repository_count", "material_course_code_count"}
RESOURCE_BINDING_FIELDS = {'repo_id', 'physical_repository_id', 'repo_type', 'attachment_repo_id'}


class Invalid(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise Invalid(message)


def unique_object(items):
    result = {}
    for key, value in items:
        require(key not in result, f'JSON 键重复：{key}')
        result[key] = value
    return result


def parse(content):
    return json.loads(content, object_pairs_hook=unique_object,
                      parse_constant=lambda value: (_ for _ in ()).throw(Invalid(f'非法 JSON 数值：{value}')))


def safe_path(value):
    require(isinstance(value, str) and value and not any(c in value for c in '\\:\x00'), f'非法路径：{value!r}')
    require(all(p not in {'', '.', '..', '.git'} for p in value.split('/')), f'非法路径：{value}')
    return value


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.parent = self.path.parent
        self.verified = set()
        self.dependencies = {self.path}
        self.raw = self.read(self.path)

    def read_bytes(self, path):
        require(not path.is_symlink() and path.is_file(), f'缺失文件或链接：{path}')
        require(path.stat().st_size <= 8 * 1024 * 1024, f'JSON 未分片或超限：{path}')
        return path.read_bytes()

    def read(self, path):
        return parse(self.read_bytes(path))

    def parts(self, ref, stack=()):
        require(len(stack) < 128, '分片嵌套过深')
        require(isinstance(ref, dict) and set(ref) == {MARKER, 'kind', 'parts'} and type(ref[MARKER]) is int and ref[MARKER] == 1, '分片引用格式无效')
        kind = ref['kind']
        require(kind in {'array', 'object'} and isinstance(ref['parts'], list) and ref['parts'], '分片容器无效')
        directory = self.parent / '.fireworks-json'
        require(not directory.is_symlink(), f'分片目录不得为链接：{directory}')
        for part in ref['parts']:
            require(isinstance(part, dict) and set(part) == {'bytes', 'sha256'}, '分片条目无效')
            digest = part['sha256']
            require(isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest), '分片摘要无效')
            require(digest not in stack, '分片循环引用')
            require(type(part['bytes']) is int and 0 <= part['bytes'] <= 8 * 1024 * 1024, '分片字节数无效')
            path = directory / (digest + '.json')
            data = self.read_bytes(path)
            require(len(data) == part['bytes'] and hashlib.sha256(data).hexdigest() == digest, f'分片内容校验失败：{path}')
            value = parse(data)
            require(isinstance(value, list if kind == 'array' else dict) and not (isinstance(value, dict) and MARKER in value), '分片容器类型不一致')
            self.dependencies.add(path)
            yield digest, value, stack + (digest,)

    def verify(self, value=None, stack=(), depth=0):
        if value is None:
            value = self.raw
        require(depth < 128, 'JSON 嵌套过深')
        if isinstance(value, dict) and MARKER in value:
            keys = set()
            for digest, part, child_stack in self.parts(value, stack):
                if isinstance(part, dict):
                    require(not keys.intersection(part), '对象分片包含重复键')
                    keys.update(part)
                if digest not in self.verified:
                    self.verify(part, child_stack, depth + 1)
                    self.verified.add(digest)
        elif isinstance(value, dict):
            for child in value.values():
                if child is not None:
                    self.verify(child, stack, depth + 1)
        elif isinstance(value, list):
            for child in value:
                if child is not None:
                    self.verify(child, stack, depth + 1)

    def items(self, value, kind):
        expected = list if kind == 'array' else dict
        if isinstance(value, dict) and MARKER in value:
            require(value['kind'] == kind, '分片集合类型不一致')
            keys = set()
            for _, part, _ in self.parts(value):
                if kind == 'object':
                    require(not keys.intersection(part), '对象分片键重复')
                    keys.update(part)
                yield from (part if kind == 'array' else part.items())
        else:
            require(isinstance(value, expected), f'预期 {kind} 集合')
            yield from (value if kind == 'array' else value.items())

    def object(self, value=None):
        return dict(self.items(self.raw if value is None else value, 'object'))

    def expand(self, value):
        if isinstance(value, dict):
            if MARKER in value:
                if value['kind'] == 'array':
                    return [self.expand(v) for v in self.items(value, 'array')]
                return {k: self.expand(v) for k, v in self.items(value, 'object')}
            return {k: self.expand(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self.expand(v) for v in value]
        return value


def reject_groups(value):
    require(not GROUP_FIELDS.intersection(value), '有效数据仍含旧资源组字段')


def locations(root):
    root = Path(root)
    if (root / 'repository-manifest.json').is_file():
        return [root / n for n in ['repository-manifest.json', 'repository-topology.v4.json', 'repository-file-routes.v4.json']]
    if (root / 'repository-manifest.no-collection.v4.json').is_file():
        return [root / n for n in ['repository-manifest.no-collection.v4.json', 'repository-topology.v4.json', 'repository-file-routes.v4.json']]
    return [root / 'data/repository-manifest.no-collection.v4.json', root / 'config/repository-topology.v4.json', root / 'config/repository-file-routes.v4.json']


def validate_classification(store, value, report=None):
    require(isinstance(value, dict), '缺少 classification 投影')
    classification = store.object(value)
    require(type(classification.get('schema_version')) is int and classification['schema_version'] == 1,
            '不支持的 classification schema_version')
    for field in ('input_digest', 'ruleset_digest'):
        digest = classification.get(field)
        require(isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest), f'classification {field} 无效')
    for field in ('generator_version', 'taxonomy_version'):
        require(isinstance(classification.get(field), str) and classification[field].strip(), f'classification {field} 缺失或无效')
    gate = store.expand(classification.get('gate'))
    require(isinstance(gate, dict) and gate.get('status') == 'pass', 'classification gate 必须为 pass')
    for field in ('reasons', 'approval_refs'):
        require(isinstance(gate.get(field), list) and all(isinstance(item, str) for item in gate[field]),
                f'classification gate {field} 无效')
    if report is not None:
        require(isinstance(report, dict) and type(report.get('schema_version')) is int and report['schema_version'] == 1,
                '不支持的 classification drift report schema_version')
        require(isinstance(report.get('gate'), dict) and report['gate'].get('status') == 'pass',
                'classification drift report gate 必须为 pass')
        for section, field, expected in (
            ('input', 'candidate_input_sha256', 'input_digest'),
            ('ruleset', 'after_digest', 'ruleset_digest'),
        ):
            container = report.get(section)
            require(isinstance(container, dict), f'classification drift report {section} 缺失')
            digest = container.get(field)
            require(isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest),
                    f'classification drift report {section}.{field} 无效')
            require(digest == classification[expected], f'classification drift report {expected} 不一致')


def validate_plan_traits(item):
    traits = item.get('plan_traits')
    require(isinstance(traits, dict), f'计划缺少 plan_traits：{item["plan_id"]}')
    for field in ('program_kind', 'degree_path', 'cooperation', 'student_population', 'special_tracks', 'teaching_languages'):
        trait = traits.get(field)
        require(isinstance(trait, dict) and 'value' in trait, f'plan_traits {field} 缺失或无效')
        require(isinstance(trait.get('status'), str) and trait['status'] in {'confirmed', 'inferred', 'unknown', 'conflicted'},
                f'plan_traits {field}.status 无效')
        value = trait['value']
        if field in ('special_tracks', 'teaching_languages'):
            require(value is None or isinstance(value, list) and all(isinstance(entry, str) for entry in value),
                    f'plan_traits {field}.value 无效')
        else:
            require(value is None or isinstance(value, str), f'plan_traits {field}.value 无效')


def validate_course_attributes(item):
    attributes = item.get('course_attributes')
    require(isinstance(attributes, dict) and isinstance(attributes.get('display_badges'), list),
            f'课程缺少 display_badges：{item["course_code"]}')
    seen, labels, previous_order = set(), set(), None
    for badge in attributes['display_badges']:
        require(isinstance(badge, dict), 'display_badges 条目无效')
        identifier = badge.get('id')
        require(isinstance(identifier, str) and identifier.strip() and identifier not in seen, 'display_badges id 缺失或重复')
        seen.add(identifier)
        label = badge.get('label')
        require(isinstance(label, str) and 2 <= len(label) <= 4 and all(
            unicodedata.name(char, '').startswith(('CJK UNIFIED IDEOGRAPH-', 'CJK COMPATIBILITY IDEOGRAPH-'))
            for char in label
        ), 'display_badges label 必须为 2–4 汉字')
        require(label not in labels, 'display_badges label 重复')
        labels.add(label)
        require('hint' in badge and (badge['hint'] is None or isinstance(badge['hint'], str)), 'display_badges hint 无效')
        order = badge.get('order')
        require(type(order) in (int, float) and -sys.float_info.max <= order <= sys.float_info.max, 'display_badges order 无效')
        require(previous_order is None or previous_order <= order, 'display_badges 顺序无效')
        previous_order = order
        refs = badge.get('evidence_refs')
        require(isinstance(refs, list) and all(isinstance(ref, str) for ref in refs), 'display_badges evidence_refs 无效')


def validate(root, *, stores=None, require_classification=False, classification_report=None):
    ms, ts, fs = stores if stores is not None else [Store(p) for p in locations(root)]
    manifest = ms.object()
    classified = require_classification or classification_report is not None or 'classification' in manifest
    if classified:
        validate_classification(ms, manifest.get('classification'), classification_report)
    for store in [ms, ts, fs]:
        store.verify()
    topology, routes = ts.expand(ts.raw), fs.expand(fs.raw)
    reject_groups(manifest)
    require(manifest.get('schema_version') == 2 and topology.get('schema_version') == routes.get('schema_version') == 4, '数据版本不一致')
    require(topology.get('generation') == routes.get('generation'), '路由与拓扑代次不一致')
    repos = topology['repositories']
    listed = {r['repo_id']: r for r in ms.items(manifest['repositories'], 'array')}
    require(set(repos) == set(listed), 'manifest 与 topology 仓库集合不一致')
    owners, physical = {}, set()
    for repo_id, repo in repos.items():
        reject_groups(repo)
        reject_groups(listed[repo_id])
        require(re.fullmatch('[A-Za-z0-9_.-]+', repo_id) and repo['repo_id'] == repo_id, '非法仓库身份')
        pid = repo.get('physical_repository_id')
        if repo['repo_type'] not in {'control', 'template'}:
            require(pid and pid not in physical, f'资料仓物理身份缺失或重复：{repo_id}')
            physical.add(pid)
        require(repo.get('course_codes', []) == listed[repo_id].get('course_codes', []), f'仓库课程成员不一致：{repo_id}')
        for code in repo.get('course_codes', []):
            require(code and code not in owners, f'课程代码重复归属：{code}')
            owners[code] = repo_id
    coded_routes = {}
    descriptors, descriptor_records = {}, {}
    pending_resources = {}
    for raw in ms.items(manifest['course_descriptors'], 'array'):
        item = ms.expand(raw)
        reject_groups(item)
        code = item['course_code']
        if classified:
            validate_course_attributes(item)
        require(isinstance(code, str) and code.strip() and code not in descriptors, f'课程描述代码缺失或重复：{code}')
        if item.get('resource_status') == 'pending_resources':
            require(code not in owners and not RESOURCE_BINDING_FIELDS.intersection(item), f'待资源课程已绑定资料仓：{code}')
            require(item.get('descriptor_id'), f'待资源课程描述身份缺失：{code}')
            pending_resources[code] = item['descriptor_id']
        else:
            require(code in owners and owners[code] == item.get('repo_id'), f'课程描述归属错误：{code}')
            require(item.get('physical_repository_id') == repos[owners[code]].get('physical_repository_id'), f'课程描述物理身份错误：{code}')
        safe_path(item['metadata_path'])
        descriptors[code] = item.get('repo_id')
        ids = item.get('record_ids', [])
        require(len(ids) == len(set(ids)), f'课程描述重复记录：{code}')
        for rid in ids:
            require(rid not in descriptor_records, f'记录属于多个描述：{rid}')
            descriptor_records[rid] = code
    require(descriptors.keys() == owners.keys() | pending_resources.keys(), '课程描述与仓库成员、待资源课程集合不符')
    plans = set()
    for raw in ms.items(manifest['curriculum_plans'], 'array'):
        item = ms.expand(raw)
        pid = item['plan_id']
        if classified:
            validate_plan_traits(item)
        require(pid and pid not in plans, '教学计划身份缺失或重复')
        safe_path(item['metadata_path'])
        plans.add(pid)
    record_plans, pending, coded = {}, set(), 0
    schedule_count = 0
    schedule_codes = set()
    for raw in ms.items(manifest['curriculum_records'], 'array'):
        item = ms.expand(raw)
        reject_groups(item)
        rid, pid, code = item['record_id'], item['source_plan'], item.get('course_code')
        require(rid and rid not in record_plans and pid in plans, f'课程记录身份或计划引用错误：{rid}')
        safe_path(item['metadata_path'])
        record_plans[rid] = pid
        if item.get('record_kind') == 'schedule':
            require(not code and not item.get('descriptor_id') and not item.get('resource_status') and
                    not any(item.get(field) for field in RESOURCE_BINDING_FIELDS), f'校历日程错误绑定课程或资料仓：{rid}')
            require(item.get('status') == item.get('identity_status') == 'schedule' and
                    isinstance(item.get('course_name'), str) and item['course_name'].strip(), f'校历日程标记或名称无效：{rid}')
            if item.get('source_course_code'):
                schedule_codes.add(item['source_course_code'])
            schedule_count += 1
        elif code:
            if code in pending_resources:
                require(item.get('resource_status') == 'pending_resources' and item.get('descriptor_id') == pending_resources[code]
                        and item.get('identity_status') == 'coded' and item.get('status') == 'pending-resources'
                        and not RESOURCE_BINDING_FIELDS.intersection(item), f'待资源课程记录错误绑定：{rid}')
            else:
                require(item.get('resource_status') != 'pending_resources' and code in owners and owners[code] == item.get('repo_id'), f'记录仓库归属错误：{rid}')
                require(item.get('physical_repository_id') == repos[owners[code]].get('physical_repository_id'), f'记录物理身份错误：{rid}')
            require(descriptor_records.pop(rid, None) == code, f'描述的记录索引不符：{rid}')
            coded += 1
        else:
            require(not item.get('descriptor_id') and not item.get('resource_status') and not any(item.get(field) for field in RESOURCE_BINDING_FIELDS), f'无代码记录错误绑定资料仓：{rid}')
            pending.add(rid)
    require(not descriptor_records, '课程描述引用不存在的记录')
    require(schedule_codes.isdisjoint(descriptors), '校历日程原始编号不得作为课程代码')
    indexes = ms.object(manifest['curriculum_metadata_indexes'])
    indexed_records, indexed_plans = set(), set()
    for pid, raw in ms.items(indexes['by_plan'], 'object'):
        require(pid in plans, f'计划索引引用不存在计划：{pid}')
        indexed_plans.add(pid)
        for rid in ms.items(raw, 'array'):
            require(rid not in indexed_records and record_plans.get(rid) == pid, f'计划记录索引错误：{rid}')
            indexed_records.add(rid)
    require(indexed_plans == plans and indexed_records == set(record_plans), '教学计划索引不完整')
    pending_list = list(ms.items(indexes['pending_course_code'], 'array'))
    require(set(pending_list) == pending and len(pending_list) == len(pending), '无代码记录索引不完整')
    layout = manifest['policy'].get('resource_layout')
    require(isinstance(layout, dict) and layout.get('allow_new_root_categories') is False, '缺少固定分类规则')
    categories = layout.get('categories', [])
    require(categories and len(categories) == len(set(categories)), '分类集合无效')
    require(not FORBIDDEN_ROUTE_FIELDS.intersection(routes), f"现行路由仍含废弃文件级字段：{sorted(FORBIDDEN_ROUTE_FIELDS.intersection(routes))}")
    require(not FORBIDDEN_SUMMARY_FIELDS.intersection(manifest.get("summary", {})), f"现行摘要仍含废弃资料统计：{sorted(FORBIDDEN_SUMMARY_FIELDS.intersection(manifest.get('summary', {})))}")
    require(not LEGACY_ALGORITHM_FIELDS.intersection(manifest.get("sources", {})), "现行 Registry 不得持久化旧聚类算法来源")
    require(not LEGACY_ALGORITHM_FIELDS.intersection(routes), "现行 Registry 不得持久化旧聚类算法字段")
    require(isinstance(routes.get("repository_routes"), list) and routes["repository_routes"], "缺少仓库级资料路由")
    repository_route_keys = set()
    for route in routes["repository_routes"]:
        reject_groups(route)
        require(set(route) == {"kind", "physical_repository_id", "repo_id", "route_key"}, f"仓库路由字段错误：{route.get('route_key')}")
        kind, key, repo = route["kind"], route["route_key"], route["repo_id"]
        require(kind in {"curriculum-course", "special-topic", "plan-record", "infrastructure"}, f"仓库路由类型无效：{kind}")
        require(isinstance(key, str) and key, f"仓库路由键无效：{key}")
        require(key not in pending_resources and key not in schedule_codes, f'待资源课程或校历日程有仓库路由：{key}')
        require(repo in repos and route["physical_repository_id"] == repos[repo].get("physical_repository_id"), f"仓库路由目标无效：{key}")
        route_key = (kind, key)
        require(route_key not in repository_route_keys, f"仓库路由重复：{kind}/{key}")
        repository_route_keys.add(route_key)
        if kind == "curriculum-course":
            require(key in owners and owners[key] == repo, f"课程路由错误：{key}")
            require(repos[repo]["repo_type"] == "course", f"课程路由指向非课程仓：{key}")
            coded_routes[key] = route
        elif kind == "special-topic":
            require(repos[repo]["repo_type"] in {"shared", "competition"}, f"专题路由指向不可路由仓：{key}")
    require(set(coded_routes) == set(owners), "课程代码缺少仓库级路由")

    expected = {
        "repository_count": len(repos),
        "course_descriptor_count": len(descriptors),
        "curriculum_record_count": len(record_plans),
        "curriculum_metadata_plan_count": len(plans),
        "curriculum_metadata_record_count": len(record_plans),
    }
    for key, value in expected.items():
        require(manifest["summary"].get(key) == value, f"汇总不一致：{key}")
    return {**expected, "coded_records": coded, "uncoded_records": len(pending), "schedule_records": schedule_count,
            "pending_resources": len(pending_resources), "repository_route_count": len(repository_route_keys),
            "verified_shards": sum(len(s.verified) for s in [ms, ts, fs]), "valid": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    args = parser.parse_args()
    try:
        print(json.dumps(validate(args.root, require_classification=True), ensure_ascii=False))
        return 0
    except (Invalid, OSError, ValueError, KeyError, TypeError) as error:
        print(f'校验失败：{error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
