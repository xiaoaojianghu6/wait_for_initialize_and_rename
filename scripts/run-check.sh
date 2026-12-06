#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/scripts/.venv"
if [[ ! -x "$VENV/bin/python" ]]; then
  "$ROOT/scripts/bootstrap-python.sh"
fi
"$VENV/bin/python" "$ROOT/scripts/test_check.py"
exec "$VENV/bin/python" "$ROOT/scripts/check-pheromone.py" "$@"
