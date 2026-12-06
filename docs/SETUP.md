# 本地搭建

## 0. 前提

- 已安装 Git、Python 3.10+
- 你是本仓库 Collaborator（**不要 fork 后再各玩各的**，除非 William 另有安排）

## 1. 克隆源仓库

```bash
git clone <仓库 HTTPS 或 SSH URL>
cd <目录名>
```

## 2. 安装检查环境与 hooks（每人一次）

```bash
./scripts/install-hooks.sh
```

说明：Git hooks **不会**随 clone 自动出现。换电脑要再装一次。

## 3. 日常

```bash
git pull
# 读 ACTIVE.yaml 和 leases.yaml → 打开包 → must_verify → 开发
./scripts/run-check.sh
git add -A && git commit -m "..."
git push
# 开 PR 合入受保护的 main
```

## 4. Agent 入口

打开本仓后，Cursor / Claude Code / Copilot 应能读到根目录适配器。若没有，手动把 `AGENTS.md` 内容贴进工具自定义说明，并强调以 `law/INFOSEMON.md` 为准。
