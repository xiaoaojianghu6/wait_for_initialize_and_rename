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

1. 看 ACTIVE 里有没有路径租约冲突。
2. 新建分支：`git checkout -b feat/<短名>`。
3. 若接手他人工作：打开对应包，**先做** `must_verify_against_code`。
4. 写入/更新自己的目标决策上下文包，登记租约。

## 交班

1. 更新 `progress` / `known_mismatches` / 假设状态。
2. 若决策变了：新包 `supersedes` 旧 id，旧包 `status: superseded`，ACTIVE 只留新包。
3. `./scripts/run-check.sh` 通过。
4. Push + PR；PR 模板勾选信息素相关项。

## 低年级常见坑

| 现象 | 处理 |
|------|------|
| push 被拒 | 你可能不是 Collaborator，或在推受保护的 main |
| hook 没跑 | 没执行 install-hooks |
| 检查报 exists | 包里写了 exists 但文件没提交 |
| 和别人改同一文件 | 看 ACTIVE 租约；先对齐再改 |
