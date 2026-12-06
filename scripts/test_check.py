#!/usr/bin/env python3
"""故意写坏的夹具。硬错误必须失败，过期和核验未过必须放行。leases/contracts schema 不合格也必须失败。"""
from __future__ import annotations

import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "check_pheromone", ROOT / "scripts" / "check-pheromone.py"
)
assert SPEC and SPEC.loader
MOD = importlib.util.module_from_spec(SPEC)
sys.modules["check_pheromone"] = MOD
SPEC.loader.exec_module(MOD)


def packet(pid: str, status: str = "active", supersedes: str = "null", check: str = "") -> str:
    verify = """
    - assumption_id: "A1"
      how: "读 src/README.md，确认应用代码还没落地。"
"""
    if check:
        verify = check
    return f"""
packet_id: "{pid}"
schema_version: "1.1"
status: "{status}"
created_at: "2026-12-06T12:00:00+08:00"
timezone: "Asia/Shanghai"
author:
  human: "ada"
  agent_tool: "test"
supersedes: {supersedes}
goal: "夹具用的一段目标，长度足够过 schema。"
decision:
  what: "夹具决策"
  why: "用来触发检查"
assumptions:
  - id: "A1"
    claim: "夹具假设成立"
    status: "believed"
evidence:
  files: []
progress:
  done: []
  not_done:
    - "无"
next_agent:
  must_read:
    - "pheromone/ACTIVE.yaml"
  must_verify_against_code:{verify}
"""


ACTIVE = """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets:
  - gdc-20261206-001
recently_superseded: []
"""

LEASES_EMPTY = """
schema_version: "1.1"
leases: []
"""

CONTRACTS = """
schema_version: "1.1"
open:
  - path: "pheromone/leases.yaml"
    why: "租约文件谁都要能改"
  - path: "pheromone/ACTIVE.yaml"
    why: "索引谁都要能改"
watch:
  - path: "design/tokens/**"
    why: "改令牌告诉写界面的人"
"""


class CheckTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.write("pheromone/ACTIVE.yaml", ACTIVE)
        self.write("pheromone/leases.yaml", LEASES_EMPTY)
        self.write("pheromone/contracts.yaml", CONTRACTS)
        self.write("pheromone/packets/gdc-20261206-001.yaml", packet("gdc-20261206-001"))

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def write(self, rel: str, text: str) -> None:
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text.strip() + "\n", encoding="utf-8")

    def report(self):
        return MOD.evaluate(self.root)

    def test_empty_lease_passes(self):
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)

    def test_two_holders_same_tree_fails(self):
        self.write("pheromone/leases.yaml", """
schema_version: "1.1"
leases:
  - id: a-auth
    holder: ada
    paths: ["src/auth/**"]
    until: "2099-01-01T00:00:00+08:00"
  - id: b-auth
    holder: bob
    paths: ["src/auth/session.ts"]
    until: "2099-01-01T00:00:00+08:00"
""")
        report = self.report()
        self.assertTrue(any("租约冲突" in e for e in report.errors), report.errors)

    def test_same_holder_overlap_ok(self):
        self.write("pheromone/leases.yaml", """
schema_version: "1.1"
leases:
  - id: a-wide
    holder: ada
    paths: ["src/**"]
    until: "2099-01-01T00:00:00+08:00"
  - id: a-narrow
    holder: ada
    paths: ["src/auth/**"]
    until: "2099-01-01T00:00:00+08:00"
""")
        self.assertEqual(self.report().errors, [])

    def test_expired_lease_yields(self):
        self.write("pheromone/leases.yaml", """
schema_version: "1.1"
leases:
  - id: old
    holder: ada
    paths: ["src/auth/**"]
    until: "2020-01-01T00:00:00+08:00"
  - id: now
    holder: bob
    paths: ["src/auth/**"]
    until: "2099-01-01T00:00:00+08:00"
""")
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)
        self.assertTrue(any("过期" in w for w in report.warnings), report.warnings)

    def test_cannot_lock_hallway(self):
        self.write("pheromone/leases.yaml", """
schema_version: "1.1"
leases:
  - id: hallway
    holder: ada
    paths: ["pheromone/**"]
    until: "2099-01-01T00:00:00+08:00"
""")
        report = self.report()
        self.assertTrue(any("共享路径" in e for e in report.errors), report.errors)

    def test_watch_is_warning(self):
        self.write("pheromone/leases.yaml", """
schema_version: "1.1"
leases:
  - id: tokens
    holder: ada
    paths: ["design/tokens/**"]
    until: "2099-01-01T00:00:00+08:00"
""")
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)
        self.assertTrue(any("design/tokens" in w for w in report.warnings))

    def test_supersedes_missing_fails(self):
        self.write("pheromone/packets/gdc-20261206-001.yaml", packet(
            "gdc-20261206-001", supersedes='"gdc-20261206-999"'
        ))
        report = self.report()
        self.assertTrue(any("不存在" in e for e in report.errors), report.errors)

    def test_supersedes_live_target_fails(self):
        self.write("pheromone/packets/gdc-20261206-002.yaml", packet("gdc-20261206-002"))
        self.write("pheromone/ACTIVE.yaml", """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets:
  - gdc-20261206-001
  - gdc-20261206-002
recently_superseded: []
""")
        self.write("pheromone/packets/gdc-20261206-002.yaml", packet(
            "gdc-20261206-002", supersedes='"gdc-20261206-001"'
        ))
        report = self.report()
        self.assertTrue(any("仍为 active" in e for e in report.errors), report.errors)

    def test_cycle_fails(self):
        self.write("pheromone/ACTIVE.yaml", """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets: []
recently_superseded: []
""")
        self.write("pheromone/packets/gdc-20261206-001.yaml", packet(
            "gdc-20261206-001", status="superseded", supersedes='"gdc-20261206-002"'
        ))
        self.write("pheromone/packets/gdc-20261206-002.yaml", packet(
            "gdc-20261206-002", status="superseded", supersedes='"gdc-20261206-001"'
        ))
        report = self.report()
        self.assertTrue(any("成环" in e for e in report.errors), report.errors)

    def test_failed_check_does_not_block(self):
        self.write("src/README.md", "没有那句暗号\n")
        self.write("pheromone/packets/gdc-20261206-001.yaml", packet(
            "gdc-20261206-001",
            check="""
    - assumption_id: "A1"
      how: "确认 README 里有暗号。找不到就改假设。"
      check:
        kind: "contains"
        path: "src/README.md"
        pattern: "暗号XYZ"
""",
        ))
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)
        self.assertTrue(any("没找到" in w for w in report.warnings), report.warnings)

    def test_stale_evidence_on_retired_packet_warns(self):
        self.write("pheromone/ACTIVE.yaml", """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets:
  - gdc-20261206-002
recently_superseded:
  - gdc-20261206-001
""")
        old = packet("gdc-20261206-001", status="superseded").replace(
            "files: []",
            'files:\n    - path: "src/gone.ts"\n      role: "exists"',
        )
        self.write("pheromone/packets/gdc-20261206-001.yaml", old)
        self.write("pheromone/packets/gdc-20261206-002.yaml", packet(
            "gdc-20261206-002", supersedes='"gdc-20261206-001"'
        ))
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)
        self.assertTrue(any("gone.ts" in w for w in report.warnings), report.warnings)

    def test_missing_evidence_fails(self):
        text = packet("gdc-20261206-001").replace(
            "files: []",
            'files:\n    - path: "src/missing.ts"\n      role: "exists"',
        )
        self.write("pheromone/packets/gdc-20261206-001.yaml", text)
        report = self.report()
        self.assertTrue(any("missing.ts" in e for e in report.errors), report.errors)

    def test_active_not_indexed_fails(self):
        self.write("pheromone/ACTIVE.yaml", """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets: []
recently_superseded: []
""")
        report = self.report()
        self.assertTrue(any("未列入" in e for e in report.errors), report.errors)

    def test_leases_key_in_active_fails(self):
        self.write("pheromone/ACTIVE.yaml", ACTIVE + "\nleases: []\n")
        report = self.report()
        self.assertTrue(any("不要写 leases" in e for e in report.errors), report.errors)

    def test_leases_missing_schema_version_fails(self):
        self.write("pheromone/leases.yaml", """
leases: []
""")
        report = self.report()
        self.assertTrue(any("leases.yaml" in e and "schema" in e for e in report.errors), report.errors)

    def test_contracts_missing_why_fails(self):
        self.write("pheromone/contracts.yaml", """
schema_version: "1.1"
open:
  - path: "pheromone/leases.yaml"
watch: []
""")
        report = self.report()
        self.assertTrue(any("contracts.yaml" in e and "schema" in e for e in report.errors), report.errors)

    def test_contracts_wrong_schema_version_fails(self):
        self.write("pheromone/contracts.yaml", """
schema_version: "1.0"
open:
  - path: "pheromone/leases.yaml"
    why: "x"
watch: []
""")
        report = self.report()
        self.assertTrue(any("contracts.yaml" in e and "schema" in e for e in report.errors), report.errors)

    def test_happy_supersede_chain(self):

        self.write("pheromone/ACTIVE.yaml", """
schema_version: "1.1"
updated_at: "2026-12-06T12:00:00+08:00"
timezone: Asia/Shanghai
active_packets:
  - gdc-20261206-002
recently_superseded:
  - gdc-20261206-001
""")
        self.write("pheromone/packets/gdc-20261206-001.yaml", packet(
            "gdc-20261206-001", status="superseded"
        ))
        self.write("pheromone/packets/gdc-20261206-002.yaml", packet(
            "gdc-20261206-002", supersedes='"gdc-20261206-001"'
        ))
        report = self.report()
        self.assertEqual(report.errors, [], report.errors)


if __name__ == "__main__":
    unittest.main()
