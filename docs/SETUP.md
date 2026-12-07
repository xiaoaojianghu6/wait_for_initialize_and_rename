# 本地搭建

## 0. 前提

- 已安装 Git（有 Agent 即可；不必为协同去装本地 hook）
- 你是本仓库 Collaborator（**不要 fork 后再各玩各的**，除非 William 另有安排）

## 1. 克隆源仓库

```bash
git clone https://github.com/xiaoaojianghu6/wait_for_initialize_and_rename.git
cd wait_for_initialize_and_rename
```

## 2. 立刻离开 main

clone 后默认在 `main`。**先切到自己的分支再干活：**

```bash
git checkout -b feat/<你的短名>
```

小改和文档也都只在这个分支上 commit / push，再开 PR。不要在 `main` 上 commit，不要 `git push origin main`。

## 3. 让 Agent 初始化本仓（每人一次，换工具再做一次）

打开本仓后，让你的 Agent 读仓库并初始化约束：

1. 必读：`AGENTS.md` → `law/INFOSEMON.md` → `pheromone/ACTIVE.yaml`。
2. Cursor / Claude Code / Copilot 通常会自动读到根目录适配器。
3. 若工具有 `/init`（或同类「初始化仓库」命令），用它指向本仓。
4. 没有自动读取时：把 `AGENTS.md` 贴进该工具的自定义说明，并强调以 `law/INFOSEMON.md` 为准。

**不要**要求自己或队友跑 `./scripts/install-hooks.sh` 才能开工。脚本仍留在仓里供需要的人选用；入门门槛是 Agent 读法则，不是装 hook。真正拦坏包合进 `main` 的是 GitHub Actions 工作流 `pheromone-check`。

## 4. 日常（永远在自己的分支）

```bash
git fetch origin
git merge origin/main          # 或按约定 rebase
# 确认：git branch 显示 feat/... 而不是 main
# 读 ACTIVE.yaml 和 leases.yaml → 打开包 → must_verify → 开发
git add -A && git commit -m "..."
git push -u origin HEAD        # 推的是当前功能分支
# 在 GitHub 上开 PR → 等 pheromone-check 绿 → 再合入 main
```

## 5. 检查谁在跑

- **PR 必过**：`.github/workflows/pheromone-check.yml`（仓库里的 `scripts/run-check.sh` 由 CI 调用）。
- 本地可选跑同一脚本做预览；**不是**加入仓库或交班的门槛。

## 6. 用 PPIO 赞助额度开发（可选）

在本仓库目录执行 `claude-ppio`，或 `~/.claude/claude-with.sh ppio`。说明见 `docs/PPIO.md`。不要把 API 密钥写入仓库。终端默认的 `claude` 不要改。
