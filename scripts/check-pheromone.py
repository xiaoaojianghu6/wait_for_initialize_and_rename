#!/usr/bin/env python3
"""机械检查：目标决策上下文包完整性、证据路径、ACTIVE 与租约一致性。

能查：schema、文件存在性、ACTIVE 引用、租约冲突、assumption 引用。
不能查：决策是否正确、Agent 是否真的做了 must_verify（见 law/FAILURE_MODES.md）。
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

try:
    import yaml
    from jsonschema import Draft202012Validator
except ImportError:
    print("缺少依赖。请先执行: scripts/bootstrap-python.sh", file=sys.stderr)
    sys.exit(2)

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schema" / "goal-decision-context.schema.json"
ACTIVE_PATH = ROOT / "pheromone" / "ACTIVE.yaml"
PACKETS_DIR = ROOT / "pheromone" / "packets"
EXAMPLES_DIR = ROOT / "pheromone" / "examples"


def load_yaml(path: Path):
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def path_conflict(a: str, b: str) -> bool:
    """粗粒度前缀冲突：foo/** 与 foo/bar 冲突；foo 与 foobar 不冲突。"""
    def norm(p: str) -> str:
        p = p.replace("\\", "/").rstrip("/")
        if p.endswith("/**"):
            p = p[:-3]
        elif p.endswith("**"):
            p = p[:-2].rstrip("/")
        return p

    na, nb = norm(a), norm(b)
    if not na or not nb:
        return True
    return na == nb or na.startswith(nb + "/") or nb.startswith(na + "/")


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)

    if not ACTIVE_PATH.exists():
        errors.append(f"缺少 {ACTIVE_PATH.relative_to(ROOT)}")
        print_report(errors, warnings)
        return 1

    active = load_yaml(ACTIVE_PATH) or {}
    active_ids = list(active.get("active_packets") or [])
    active_leases = list(active.get("leases") or [])

    # 正式包
    packet_files = sorted(PACKETS_DIR.glob("gdc-*.yaml"))
    packets_by_id: dict[str, dict] = {}

    for pf in packet_files:
        if ".example." in pf.name:
            errors.append(f"正式 packets/ 中不应含 example 文件: {pf.name}")
            continue
        data = load_yaml(pf)
        if not isinstance(data, dict):
            errors.append(f"{pf.name}: 无法解析为对象")
            continue
        for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
            errors.append(f"{pf.name}: schema: {err.message}")
        pid = data.get("packet_id")
        if pid:
            if pid in packets_by_id:
                errors.append(f"重复 packet_id: {pid}")
            packets_by_id[pid] = data
            expected_name = f"{pid}.yaml"
            if pf.name != expected_name:
                errors.append(f"{pf.name}: 文件名应与 packet_id 一致（期望 {expected_name}）")

        # evidence exists
        for item in (data.get("evidence") or {}).get("files") or []:
            role = item.get("role")
            rel = item.get("path")
            if role == "exists" and rel:
                if not (ROOT / rel).exists():
                    errors.append(f"{pf.name}: evidence 声称 exists 但不存在: {rel}")

        # must_verify assumption ids
        assumption_ids = {a.get("id") for a in (data.get("assumptions") or [])}
        for v in (data.get("next_agent") or {}).get("must_verify_against_code") or []:
            aid = v.get("assumption_id")
            if aid not in assumption_ids:
                errors.append(f"{pf.name}: must_verify 引用未知 assumption_id: {aid}")

        # soft length warning (lost-in-the-middle mitigation)
        blob = json.dumps(data, ensure_ascii=False)
        if len(blob) > 8000:
            warnings.append(f"{pf.name}: 包体积较大（{len(blob)} chars），关键字段可能被长上下文淹没")

    # ACTIVE 引用
    for pid in active_ids:
        if pid not in packets_by_id:
            errors.append(f"ACTIVE.yaml 引用了不存在的包: {pid}")
        else:
            st = packets_by_id[pid].get("status")
            if st != "active":
                errors.append(f"ACTIVE 列出 {pid} 但其 status={st}")

    for pid, data in packets_by_id.items():
        if data.get("status") == "active" and pid not in active_ids:
            errors.append(f"{pid} status=active 但未列入 ACTIVE.yaml")

    # 租约：ACTIVE 与包内一致 + 无重叠
    lease_entries: list[tuple[str, str, str]] = []  # path, holder, source
    for lease in active_leases:
        holder = lease.get("holder", "?")
        for p in lease.get("paths") or []:
            lease_entries.append((p, holder, "ACTIVE.yaml"))

    for pid in active_ids:
        data = packets_by_id.get(pid) or {}
        for lease in data.get("path_leases") or []:
            holder = lease.get("holder", "?")
            for p in lease.get("paths") or []:
                lease_entries.append((p, holder, pid))

    for i in range(len(lease_entries)):
        for j in range(i + 1, len(lease_entries)):
            p1, h1, s1 = lease_entries[i]
            p2, h2, s2 = lease_entries[j]
            if h1 == h2 and s1 == s2:
                continue
            # 同一 holder 在 ACTIVE 与包内重复声明同一路径 → 允许
            if h1 == h2 and path_conflict(p1, p2):
                continue
            if h1 != h2 and path_conflict(p1, p2):
                errors.append(
                    f"租约冲突: {p1} ({h1} via {s1}) ↔ {p2} ({h2} via {s2})"
                )

    # 示例包：只做 schema 检查；ACTIVE 不得引用「仅存在于 examples」的 id
    example_ids: set[str] = set()
    for ef in sorted(EXAMPLES_DIR.glob("*.example.yaml")):
        data = load_yaml(ef)
        if not isinstance(data, dict):
            errors.append(f"示例 {ef.name}: 无法解析")
            continue
        for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
            errors.append(f"示例 {ef.name}: schema: {err.message}")
        eid = data.get("packet_id")
        if eid:
            example_ids.add(eid)
    for pid in active_ids:
        if pid in example_ids and pid not in packets_by_id:
            errors.append(f"ACTIVE 引用了仅存在于 examples 的包: {pid}")

    print_report(errors, warnings)
    return 1 if errors else 0


def print_report(errors: list[str], warnings: list[str]) -> None:
    print("=== pheromone check ===")
    print(f"root: {ROOT}")
    print(f"time: {datetime.now().astimezone().isoformat()}")
    if warnings:
        print("-- warnings --")
        for w in warnings:
            print(f"WARN: {w}")
    if errors:
        print("-- errors --")
        for e in errors:
            print(f"ERR:  {e}")
        print(f"FAILED ({len(errors)} errors)")
    else:
        print("OK: 机械检查通过（不代表语义对齐）")


if __name__ == "__main__":
    sys.exit(main())
