#!/usr/bin/env python3
"""决策包、租约、共享缝的机械检查。

拦住提交：字段不齐、活跃包的证据路径缺失、ACTIVE 对不上、supersedes 断链或成环、
leases/contracts 的 schema_version 与结构、未过期租约互相重叠、未过期租约盖住 open 路径。

只打印：租约过期、check 未命中、盖住 watch 路径、包过长、退役包没人引用。
核验未过不拒绝提交。证伪假设的那一次提交必须过得去。
"""
from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

try:
    import yaml
    from jsonschema import Draft202012Validator
except ImportError:
    print("缺少依赖。请先执行: scripts/bootstrap-python.sh", file=sys.stderr)
    sys.exit(2)

REPO = Path(__file__).resolve().parents[1]
SCHEMA_PATH = REPO / "schema" / "goal-decision-context.schema.json"
LEASES_SCHEMA_PATH = REPO / "schema" / "leases.schema.json"
CONTRACTS_SCHEMA_PATH = REPO / "schema" / "contracts.schema.json"

TEXT_SUFFIXES = {
    ".yaml", ".yml", ".md", ".json", ".txt", ".py", ".ts", ".tsx",
    ".js", ".jsx", ".css", ".html", ".sh", ".toml",
}
MAX_SCAN_FILES = 2000
MAX_FILE_BYTES = 512 * 1024
PACKET_WARN_CHARS = 8000


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def code(self) -> int:
        return 1 if self.errors else 0


def load_yaml(path: Path):
    with path.open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def validate_against_schema(data: object, schema_path: Path, label: str, report: Report) -> bool:
    """结构校验。schema 缺失或字段不合格写 errors，返回是否通过。"""
    if not schema_path.exists():
        report.errors.append(f"缺少 schema: {schema_path.name}")
        return False
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)
    errs = sorted(validator.iter_errors(data), key=lambda e: list(e.path))
    for err in errs[:12]:
        loc = "/".join(str(x) for x in err.path) or "(root)"
        report.errors.append(f"{label}: schema[{loc}]: {err.message}")
    if len(errs) > 12:
        report.errors.append(f"{label}: 另有 {len(errs) - 12} 条 schema 错误未列出")
    return not errs


def resolve_side_schema(root: Path, name: str, fallback: Path) -> Path:
    """夹具根目录若自带 schema/ 则用之，否则用仓库真源。"""
    candidate = root / "schema" / name
    return candidate if candidate.exists() else fallback


def rel(root: Path, path: Path) -> str:
    try:
        return str(path.relative_to(root))
    except ValueError:
        return str(path)


def norm_lease_path(p: str) -> str:
    p = p.replace("\\", "/").strip().rstrip("/")
    if p.endswith("/**"):
        p = p[:-3]
    elif p.endswith("**"):
        p = p[:-2].rstrip("/")
    return p


def paths_conflict(a: str, b: str) -> bool:
    na, nb = norm_lease_path(a), norm_lease_path(b)
    if not na or not nb:
        return True
    return na == nb or na.startswith(nb + "/") or nb.startswith(na + "/")


def parse_until(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt


def find_cycle(edges: dict[str, str]) -> bool:
    white, gray, black = 0, 1, 2
    color: dict[str, int] = {}

    def dfs(node: str) -> bool:
        color[node] = gray
        nxt = edges.get(node)
        if nxt:
            state = color.get(nxt, white)
            if state == gray or (state == white and dfs(nxt)):
                return True
        color[node] = black
        return False

    return any(color.get(node, white) == white and dfs(node) for node in edges)


def iter_text_files(root: Path, rel_path: str) -> list[Path]:
    target = root / rel_path
    if target.is_file():
        return [target]
    if not target.is_dir():
        return []
    found: list[Path] = []
    for path in target.rglob("*"):
        if len(found) >= MAX_SCAN_FILES:
            break
        if not path.is_file():
            continue
        if path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        if any(part in {".git", ".venv", "node_modules"} for part in path.parts):
            continue
        found.append(path)
    return found


def search_tree(root: Path, rel_path: str, pattern: str) -> tuple[str, list[str]]:
    """返回 (状态, 命中)。状态：ok / missing / bad_pattern。"""
    try:
        cre = re.compile(pattern)
    except re.error as exc:
        return f"bad_pattern: {exc}", []
    files = iter_text_files(root, rel_path)
    if not (root / rel_path).exists():
        return "missing", []
    hits: list[str] = []
    for path in files:
        try:
            if path.stat().st_size > MAX_FILE_BYTES:
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for i, line in enumerate(text.splitlines(), start=1):
            if cre.search(line):
                hits.append(f"{rel(root, path)}:{i}")
                if len(hits) >= 5:
                    return "ok", hits
    return "ok", hits


def load_packets(root: Path, schema: dict, report: Report) -> dict[str, dict]:
    packets_dir = root / "pheromone" / "packets"
    validator = Draft202012Validator(schema)
    packets: dict[str, dict] = {}
    if not packets_dir.is_dir():
        return packets
    for pf in sorted(packets_dir.glob("gdc-*.yaml")):
        if ".example." in pf.name:
            report.errors.append(f"正式 packets/ 中不应含 example 文件: {pf.name}")
            continue
        data = load_yaml(pf)
        if not isinstance(data, dict):
            report.errors.append(f"{pf.name}: 无法解析为对象")
            continue
        for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
            report.errors.append(f"{pf.name}: schema: {err.message}")
        pid = data.get("packet_id")
        if not isinstance(pid, str):
            continue
        if pid in packets:
            report.errors.append(f"重复 packet_id: {pid}")
        packets[pid] = data
        expected = f"{pid}.yaml"
        if pf.name != expected:
            report.errors.append(f"{pf.name}: 文件名应与 packet_id 一致（期望 {expected}）")
        blob = json.dumps(data, ensure_ascii=False)
        if len(blob) > PACKET_WARN_CHARS:
            report.warnings.append(
                f"{pf.name}: 包有 {len(blob)} 字，关键句容易被埋"
            )
    return packets


def check_examples(root: Path, schema: dict, active_ids: list[str], packet_ids: set[str], report: Report) -> None:
    examples = root / "pheromone" / "examples"
    if not examples.is_dir():
        return
    validator = Draft202012Validator(schema)
    example_ids: set[str] = set()
    for ef in sorted(examples.glob("*.example.yaml")):
        data = load_yaml(ef)
        if not isinstance(data, dict):
            report.errors.append(f"示例 {ef.name}: 无法解析")
            continue
        for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
            report.errors.append(f"示例 {ef.name}: schema: {err.message}")
        eid = data.get("packet_id")
        if isinstance(eid, str):
            example_ids.add(eid)
    for pid in active_ids:
        if pid in example_ids and pid not in packet_ids:
            report.errors.append(f"ACTIVE 引用了仅存在于 examples 的包: {pid}")


def check_active(active: dict, packets: dict[str, dict], report: Report) -> list[str]:
    if "leases" in active:
        report.errors.append(
            "ACTIVE.yaml 不要写 leases。租约只放 pheromone/leases.yaml"
        )
    active_ids = list(active.get("active_packets") or [])
    if not isinstance(active_ids, list) or not all(isinstance(x, str) for x in active_ids):
        report.errors.append("ACTIVE.yaml 的 active_packets 必须是字符串列表")
        return []
    for pid in active_ids:
        if pid not in packets:
            report.errors.append(f"ACTIVE.yaml 引用了不存在的包: {pid}")
            continue
        status = packets[pid].get("status")
        if status != "active":
            report.errors.append(f"ACTIVE 列出 {pid} 但其 status={status}")
    for pid, data in packets.items():
        if data.get("status") == "active" and pid not in active_ids:
            report.errors.append(f"{pid} status=active 但未列入 ACTIVE.yaml")
    recent = active.get("recently_superseded") or []
    if isinstance(recent, list):
        for pid in recent:
            if not isinstance(pid, str):
                continue
            if pid in active_ids:
                report.errors.append(f"{pid} 同时出现在 active_packets 和 recently_superseded")
            elif pid not in packets:
                report.warnings.append(f"recently_superseded 里的 {pid} 仓库中没有这份包")
    return active_ids


def check_supersedes(packets: dict[str, dict], report: Report) -> None:
    edges: dict[str, str] = {}
    incoming: dict[str, list[str]] = {}
    for pid, data in packets.items():
        old = data.get("supersedes")
        if old is None:
            continue
        if not isinstance(old, str) or not old:
            report.errors.append(f"{pid}: supersedes 应为 packet_id 或 null")
            continue
        if old not in packets:
            report.errors.append(f"{pid}: supersedes 指向不存在的包 {old}")
            continue
        status = packets[old].get("status")
        if status == "active":
            report.errors.append(
                f"{pid}: supersedes 指向仍为 active 的 {old}。先把旧包标成 superseded"
            )
        edges[pid] = old
        incoming.setdefault(old, []).append(pid)
    if find_cycle(edges):
        report.errors.append("supersedes 成环，旧包退不出去")
    for pid, data in packets.items():
        if data.get("status") not in {"superseded", "closed"}:
            continue
        if pid not in incoming:
            report.warnings.append(
                f"{pid} 已是 {data.get('status')}，没有更新的包指向它。有空补上 supersedes"
            )
    for old, news in incoming.items():
        if len(news) > 1:
            report.warnings.append(
                f"{old} 被多个包取代: {', '.join(news)}。留一条主链即可"
            )


def check_evidence_and_verify(root: Path, packets: dict[str, dict], report: Report) -> None:
    for pid, data in packets.items():
        live = data.get("status") == "active"
        for item in (data.get("evidence") or {}).get("files") or []:
            if item.get("role") == "exists" and item.get("path"):
                if not (root / item["path"]).exists():
                    msg = f"{pid}: evidence 声称 exists 但不存在: {item['path']}"
                    if live:
                        report.errors.append(msg)
                    else:
                        report.warnings.append(msg + "（退役包，不挡提交）")
        assumption_ids = {a.get("id") for a in (data.get("assumptions") or [])}
        for verify in (data.get("next_agent") or {}).get("must_verify_against_code") or []:
            aid = verify.get("assumption_id")
            if aid not in assumption_ids:
                report.errors.append(f"{pid}: must_verify 引用未知 assumption_id: {aid}")
            check = verify.get("check")
            if live and isinstance(check, dict):
                run_check_probe(root, pid, aid, check, report)


def run_check_probe(root: Path, pid: str, aid: object, check: dict, report: Report) -> None:
    kind = check.get("kind")
    rel_path = check.get("path")
    pattern = check.get("pattern")
    if not isinstance(rel_path, str) or not isinstance(pattern, str):
        return
    if len(pattern) > 200:
        report.warnings.append(f"{pid}: {aid} 的 pattern 过长，已跳过")
        return
    status, hits = search_tree(root, rel_path, pattern)
    label = f"{pid} {aid} ({kind} {pattern!r} @ {rel_path})"
    if status == "missing":
        report.warnings.append(f"{label}: 路径还不存在，核对跳过")
        return
    if status.startswith("bad_pattern"):
        report.warnings.append(f"{label}: 正则无法编译（{status}）")
        return
    if kind == "contains" and not hits:
        report.warnings.append(
            f"{label}: 没找到。把假设标成 falsified 或写入 known_mismatches。本次不挡提交"
        )
    elif kind == "absent" and hits:
        shown = ", ".join(hits)
        report.warnings.append(
            f"{label}: 仍能找到（{shown}）。核对后再改包。本次不挡提交"
        )


def load_lease_rows(root: Path, packets: dict[str, dict], report: Report) -> list[dict]:
    path = root / "pheromone" / "leases.yaml"
    if not path.exists():
        report.errors.append("缺少 pheromone/leases.yaml。没有租约时写 leases: []")
        return []
    data = load_yaml(path) or {}
    if not isinstance(data, dict):
        report.errors.append("leases.yaml 必须是对象，包含 leases 列表")
        return []
    schema_ok = validate_against_schema(
        data, resolve_side_schema(root, "leases.schema.json", LEASES_SCHEMA_PATH), "leases.yaml", report
    )
    rows = data.get("leases")
    if not isinstance(rows, list):
        return []
    seen_ids: set[str] = set()
    clean: list[dict] = []
    for i, row in enumerate(rows, start=1):
        if not isinstance(row, dict):
            if schema_ok:
                report.errors.append(f"leases.yaml 第 {i} 条不是对象")
            continue
        lid = row.get("id")
        holder = row.get("holder")
        paths = row.get("paths")
        until_raw = row.get("until")
        where = f"租约 {lid or i}"
        if isinstance(lid, str):
            if lid in seen_ids:
                report.errors.append(f"重复租约 id: {lid}")
            else:
                seen_ids.add(lid)
        if not isinstance(paths, list):
            paths = []
        until = parse_until(until_raw)
        if until is None and isinstance(until_raw, str):
            report.errors.append(
                f"{where}: until 要用带时区的 ISO-8601，如 2026-12-20T20:00:00+08:00"
            )
        elif until is None and schema_ok:
            report.errors.append(
                f"{where}: until 要用带时区的 ISO-8601，如 2026-12-20T20:00:00+08:00"
            )
        packet_id = row.get("packet_id")
        if packet_id is not None:
            if packet_id not in packets:
                report.errors.append(f"{where}: packet_id {packet_id} 不存在")
            elif packets[packet_id].get("status") != "active":
                report.warnings.append(
                    f"{where}: 还指向已退役的包 {packet_id}。目录还要占着就改指向，否则删掉这条"
                )
        clean.append({
            "id": lid,
            "holder": holder,
            "paths": [p for p in paths if isinstance(p, str) and p.strip()] if isinstance(paths, list) else [],
            "until": until,
            "packet_id": packet_id,
        })
    return clean



def load_contracts(root: Path, report: Report) -> tuple[list[dict], list[dict]]:
    path = root / "pheromone" / "contracts.yaml"
    if not path.exists():
        report.errors.append("缺少 pheromone/contracts.yaml")
        return [], []
    data = load_yaml(path) or {}
    if not isinstance(data, dict):
        report.errors.append("contracts.yaml 必须是对象")
        return [], []
    validate_against_schema(
        data, resolve_side_schema(root, "contracts.schema.json", CONTRACTS_SCHEMA_PATH), "contracts.yaml", report
    )

    def read_list(key: str) -> list[dict]:
        raw = data.get(key) or []
        if not isinstance(raw, list):
            return []
        out = []
        for item in raw:
            if isinstance(item, dict) and isinstance(item.get("path"), str):
                out.append(item)
        return out

    return read_list("open"), read_list("watch")



def check_leases(rows: list[dict], open_paths: list[dict], watch_paths: list[dict], report: Report) -> None:
    now = datetime.now().astimezone()
    live: list[dict] = []
    for row in rows:
        until = row["until"]
        if until is None:
            continue
        if until <= now:
            report.warnings.append(
                f"租约 {row['id']}（{row['holder']}）已于 {until.isoformat()} 过期，不再占目录。有空从 leases.yaml 删掉"
            )
            continue
        live.append(row)

    for row in live:
        for lease_path in row["paths"]:
            for item in open_paths:
                if paths_conflict(lease_path, item["path"]):
                    report.errors.append(
                        f"租约 {row['id']} 盖住了共享路径 {item['path']}。"
                        "这条路径谁都要能改，不要独占"
                    )
            for item in watch_paths:
                if paths_conflict(lease_path, item["path"]):
                    why = item.get("why") or "改了在 PR 里说一声"
                    report.warnings.append(
                        f"租约 {row['id']} 盖住 {item['path']}。{why}"
                    )

    for i, left in enumerate(live):
        for right in live[i + 1:]:
            if left["holder"] == right["holder"]:
                continue
            for a in left["paths"]:
                for b in right["paths"]:
                    if paths_conflict(a, b):
                        report.errors.append(
                            f"租约冲突: {a}（{left['holder']} / {left['id']}）"
                            f" ↔ {b}（{right['holder']} / {right['id']}）"
                        )


def evaluate(root: Path, schema_path: Path = SCHEMA_PATH) -> Report:
    report = Report()
    if not schema_path.exists():
        report.errors.append(f"缺少 schema: {schema_path}")
        return report
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    active_path = root / "pheromone" / "ACTIVE.yaml"
    if not active_path.exists():
        report.errors.append("缺少 pheromone/ACTIVE.yaml")
        return report
    active = load_yaml(active_path) or {}
    if not isinstance(active, dict):
        report.errors.append("ACTIVE.yaml 无法解析为对象")
        return report

    packets = load_packets(root, schema, report)
    active_ids = check_active(active, packets, report)
    check_examples(root, schema, active_ids, set(packets), report)
    check_supersedes(packets, report)
    check_evidence_and_verify(root, packets, report)
    rows = load_lease_rows(root, packets, report)
    open_paths, watch_paths = load_contracts(root, report)
    check_leases(rows, open_paths, watch_paths, report)
    return report


def print_report(report: Report, root: Path) -> None:
    print("=== pheromone check ===")
    print(f"root: {root}")
    print(f"time: {datetime.now().astimezone().isoformat()}")
    if report.warnings:
        print("-- warnings（不挡提交）--")
        for w in report.warnings:
            print(f"WARN: {w}")
    if report.errors:
        print("-- errors --")
        for e in report.errors:
            print(f"ERR:  {e}")
        print(f"FAILED ({len(report.errors)} errors)")
    elif report.warnings:
        print(f"OK: 可通过提交（{len(report.warnings)} 条提示，不代表决策正确）")
    else:
        print("OK: 机械检查通过（不代表决策正确）")


def main() -> int:
    root = REPO
    if len(sys.argv) > 1:
        root = Path(sys.argv[1]).resolve()
    report = evaluate(root)
    print_report(report, root)
    return report.code


if __name__ == "__main__":
    sys.exit(main())
