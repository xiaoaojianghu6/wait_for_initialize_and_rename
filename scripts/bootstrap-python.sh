#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/scripts/.venv"
python3 -m venv "$VENV"
"$VENV/bin/pip" install -q -r "$ROOT/scripts/requirements.txt"
echo "已准备 $VENV"
echo "检查命令: scripts/run-check.sh"
