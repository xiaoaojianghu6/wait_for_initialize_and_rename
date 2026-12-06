# 队友操作手册（点击级）

## 仓库关系

- William 建 **Public** 源仓库。
- 另外两人接受 **Collaborator（Write）** 邀请：GitHub 邮件或 Notification → Accept invitation。
- **默认不 fork**。直接 clone 源仓库，在功能分支上推送并开 PR。

## 保护 main

- `main` 禁止直推（在 GitHub Settings → Branches 配置）。
- 合并方式由 William 定（merge commit 或 squash）；选定后写进队伍约定，不要混用。

## 第一次

1. 接受邀请。
2. Clone。
3. 跑 `./scripts/install-hooks.sh`。
4. 读 `law/INFOSEMON.md` 前两节 + `pheromone/ACTIVE.yaml`。

## 领任务

1. 看 `pheromone/leases.yaml`。别人的 `until` 还没到，就不要改那棵目录。过期的当没人占。
2. 新建分支：`git checkout -b feat/<短名>`。
3. 接手他人决策：打开 ACTIVE 里的包（当前是协议自举链的 `003`），做 `must_verify_against_code`。对不上就改假设或写 `known_mismatches`，然后继续。不必为骨架阶段的产品约束去翻退役包。
4. 只是占目录：在 `leases.yaml` 加一条。决策没变就不要新开包。产品选题锁定前，不要另开虚构的产品目标决策上下文包。

## 交班

1. 进度或假设有变，改当前包。决策变了才新开包：`supersedes` 指向旧 id，旧包 `status: superseded`，ACTIVE 只留新包。
2. 目录做完了，删掉自己的租约。别为了放手去 supersede。
3. `./scripts/run-check.sh`。出现 `WARN` 可以提交。出现 `ERR` 先改。
4. Push + PR。动了 `contracts.yaml` 里 watch 的路径，在 PR 里说一声。

## 低年级常见坑

| 现象 | 处理 |
|------|------|
| push 被拒 | 你可能不是 Collaborator，或在推受保护的 main |
| hook 没跑 | 没执行 install-hooks |
| 检查报 exists | 包里写了 exists 但文件没提交 |
| 和别人改同一目录 | 看 `leases.yaml`。未过期才算占用。对不上就先说话 |
