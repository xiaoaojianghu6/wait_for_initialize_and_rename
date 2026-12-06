#!/usr/bin/env bash
# Git hooks 不会随 clone 自动生效。每位贡献者本地执行一次本脚本。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GIT_DIR="$(git -C "$ROOT" rev-parse --git-dir 2>/dev/null || true)"
if [[ -z "$GIT_DIR" ]]; then
  echo "当前目录还不是 git 仓库。请先 git init / clone 后再运行。"
  exit 1
fi
# 解析 .git 为绝对路径
if [[ "$GIT_DIR" != /* ]]; then
  GIT_DIR="$ROOT/$GIT_DIR"
fi
HOOKS="$GIT_DIR/hooks"
mkdir -p "$HOOKS"
cat > "$HOOKS/pre-commit" <<'HOOK'
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
"$ROOT/scripts/run-check.sh"
HOOK
chmod +x "$HOOKS/pre-commit" "$ROOT/scripts/"*.sh "$ROOT/scripts/check-pheromone.py"
# 确保依赖
"$ROOT/scripts/bootstrap-python.sh"
echo "已安装 pre-commit → 运行 scripts/run-check.sh"
echo "提醒: 其他机器 clone 后必须各自再跑一次本脚本。"
