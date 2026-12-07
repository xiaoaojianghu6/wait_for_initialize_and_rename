# 队友操作手册

## 仓库关系

- William 建 **Public** 源仓库。
- 另外两人接受 **Collaborator（Write）** 邀请：GitHub 邮件或 Notification → Accept invitation。
- **默认不 fork**。直接 clone 源仓库，在**自己的功能分支**上推送并开 PR。

## 保护 main

- `main` **禁止直推**。GitHub 已开分支保护；`git push origin main` 会被拒绝。
- **小改和文档也一样，一律：**
  1. 在自己的分支上 commit；
  2. `git push -u origin feat/<短名>`（推的是**你的分支**，不是 main）；
  3. 在 GitHub 上开 PR 合入 `main`。
- **不要**在 `main` 上 commit，**不要** `git push origin main`。
- 合并方式由 William 定（merge commit 或 squash）；选定后写进队伍约定，不要混用。

## 第一次（不装 hook）

1. 接受 Collaborator 邀请。
2. Clone 源仓库（不要 fork）：
   ```bash
   git clone https://github.com/xiaoaojianghu6/wait_for_initialize_and_rename.git
   cd wait_for_initialize_and_rename
   ```
3. **立刻切到自己的功能分支**（clone 后默认停在 `main`，先切走再干活）：
   ```bash
   git checkout -b feat/<你的短名>
   ```
4. 打开仓库，让自己的 **Agent 初始化本仓**：
   - 先读 `AGENTS.md` 与 `law/INFOSEMON.md`，以及 `pheromone/ACTIVE.yaml`。
   - Cursor / Claude Code / Copilot 一般会自动读到根目录适配器（`AGENTS.md`、`CLAUDE.md`、`.cursor/rules/`、copilot-instructions）。
   - 若工具提供 `/init` 或同类「初始化仓库」命令，用它。
   - 没有自动读取时：把 `AGENTS.md` 贴进该工具的自定义说明，并写明以 `law/INFOSEMON.md` 为准。
5. **不要**为了加入仓库去跑 `install-hooks.sh`。约束靠 Agent 读法则 + GitHub Actions 的 `pheromone-check`（PR 必过）。

## 领任务

1. `git pull` 更新（在你自己的分支上：`git fetch origin && git merge origin/main`，或 rebase，按队伍约定）。
2. 看 `pheromone/leases.yaml`。别人的 `until` 还没到，就不要改那棵目录。过期的当没人占。
3. 确认当前不在 `main`：`git branch` 应显示 `feat/...`。若在 `main`，先 `git checkout -b feat/<短名>`。
4. 接手他人决策：打开 ACTIVE 里的包（协议自举链的 `gdc-20261206-003`，以及工具侧并行包 `gdc-20261207-001`），做 `must_verify_against_code`。对不上就改假设或写 `known_mismatches`，然后继续。不必为骨架阶段的产品约束去翻退役包。若要用 PPIO 赞助额度开发，见 `docs/PPIO.md`，不要把密钥写入仓库。
5. 只是占目录：在 `leases.yaml` 加一条。决策没变就不要新开包。产品选题锁定前，不要另开虚构的产品目标决策上下文包。

## 交班

1. 进度或假设有变，改当前包。决策变了才新开包：`supersedes` 指向旧 id，旧包 `status: superseded`，ACTIVE 只留新包。
2. 目录做完了，删掉自己的租约。别为了放手去 supersede。
3. 在自己的分支上 commit → push → 开 PR。真正拦坏包的是 PR 上的 **pheromone-check**（GitHub Actions）。本地不必为入门去装 hook；Agent 应遵守 `law/INFOSEMON.md`。
4. 动了 `contracts.yaml` 里 watch 的路径，在 PR 里说一声。

## 开发模型（PPIO）

William 的 Mac 已接入黑客松赞助商 PPIO 的额度，入口是 `claude-ppio`（或 `~/.claude/claude-with.sh ppio`）。主模型 `minimax/minimax-m4`。密钥不进仓库，细节见 `docs/PPIO.md`。这不改变「不要直推 main」和选题未锁定的约定。

## 常见问题

| 现象 | 处理 |
|------|------|
| push 被拒 | 你可能不是 Collaborator，或在推受保护的 `main`。改成推 `feat/...` 再开 PR |
| 发现自己在 main 上改完了 / 已经 commit | 不要 `git push origin main`。先建分支带走提交：`git checkout -b feat/<短名>`（提交会跟着走），再 `git push -u origin feat/<短名>` 开 PR。不要对 main 做 force push |
| 检查报 exists | 包里写了 exists 但文件没提交进这次 PR |
| 和别人改同一目录 | 看 `leases.yaml`。未过期才算占用。对不上就先说话 |
| PR 上 pheromone-check 红了 | 点进 Actions 看 ERR；按法则改包或租约后推同一分支，检查会重跑 |
