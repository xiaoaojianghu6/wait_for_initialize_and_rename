# 信息素法则（Law）

> 稳定层。评委和队友应能读懂。日常开发很少改这里。改法则单独开 PR。

## 1. 问题

三人各带本地 Coding Agent，对同一 Git 仓库推进。Agent 交上来的通常是 diff。目标、决策、假设、否决项留在对方电脑的会话里。下一棒读不到。

本仓库不声称已经把对齐做完。法则只压低一组列得出来的失败（见 `FAILURE_MODES.md`）。

快是约束。规则只拦「两人会改坏同一处」和「下一棒会读到断链」。过期、提醒、核对未过，打印出来，不挡提交。

## 2. 痕迹放在哪

群体智能里的 stigmergy：个体改共享环境，别人读环境再行动，不共享脑子里的状态。痕迹会过期，过期的不该继续挡路。

| 概念 | 在本仓库 |
|------|----------|
| 环境 | Git 仓库 |
| 决策痕迹 | `pheromone/packets/` 里的目标决策上下文 |
| 目录占用 | `pheromone/leases.yaml`，一份短表。过期自动让路 |
| 不能独占的走廊 | `pheromone/contracts.yaml` 的 open |
| 谁的决策还有效 | `pheromone/ACTIVE.yaml`，只列活跃包的 id |
| 人自己的会话 | 不进仓，也不倾倒思维链 |

租约和决策分开，是因为租约天天改，决策很少改。抄在同一个文件里，合并冲突会打在决策正文上。

## 3. 术语

- 信息素：整套法则。
- 目标决策上下文：一次决策交接的结构化单元。对外就用这个名字。

## 4. 分层

```
law/          法则、失败模式、上传规则
schema/       决策包的字段
pheromone/    包、ACTIVE 索引、租约、共享缝
ownership/    租约怎么领、怎么让
adapters/     各 Agent 的薄入口，不复制法则
scripts/      检查。硬错误挡提交，提示不挡
```

## 5. 什么要拦住，什么只是提示

硬条件，不过就先别提交：

1. `ACTIVE.yaml` 里的每个 id 都有包，且该包 `status` 为 `active`。反过来，`active` 的包必须出现在索引里。
2. 包符合 `schema/goal-decision-context.schema.json`。
3. 活跃包的 `evidence.files` 里 `role: exists` 的路径真实存在。`planned` 可以还没有。退役包里的路径丢了只提示。
4. `leases.yaml` 里未过期的租约，不同 holder 的路径不重叠。
5. 未过期租约不得盖住 `contracts.yaml` 的 open 路径。交班文件不能被一个人独占。
6. `supersedes` 若不是 null，必须指向存在的包，且那个包已经是 `superseded` 或 `closed`。链条不能成环。
7. `must_verify_against_code` 里的 `assumption_id` 在本包找得到。

提示，命令照样成功：

- 租约过了 `until`：不占目录。有空删掉那一行。不用为了放手去 supersede 一份决策。
- 包里的 `check` 没对上：把假设改成 `falsified`，或写进 `known_mismatches`。正在提交这个修正时，检查不会把你挡在门外。
- 租约盖住 watch 路径：PR 里告诉相关的人。
- 包长过 8000 字：关键句容易被埋。

代码和 `design/` 仍是真相。叙事对不上，先改包，再改功能。

## 6. 一轮怎么走

1. 拉最新代码。
2. 读 `ACTIVE.yaml`，打开它列的包。看一眼 `leases.yaml`，别进别人还没过期的目录。
3. 做包里的 `must_verify_against_code`。对不上就改假设或写 mismatch，然后继续。
4. 要占目录：只改 `leases.yaml`。决策没变就不要新开包。
5. 开发。动设计资产时遵守 `UPLOAD.md`。动 watch 路径时在 PR 里说一声。
6. 决策变了：新包 `supersedes` 旧 id，旧包改成 `superseded`，ACTIVE 只留新包。
7. 在自己的功能分支上提交并开 PR。合入门槛是 GitHub Actions `pheromone-check`。有 ERR 先改；WARN 不挡合入。

领目录不是一次决策。两件事分开，交接才快。一切改动（含日常小任务）走分支 + PR，不要直推 `main`。

## 7. 本地 Agent

约束同步给各人使用的 Agent，而不是靠本机安装 Git hooks。入口只做指针：`AGENTS.md`、`CLAUDE.md`、`.cursor/rules/infosemon.mdc`、`.github/copilot-instructions.md`。被要求初始化本仓时，Agent 按 `AGENTS.md` 阅读本文件与 ACTIVE。规则以本文件为准。

`scripts/install-hooks.sh` / `run-check.sh` 仍留在仓内供选用；**不是**加入仓库的门槛。没装 hook 也不会把坏包合进 `main`——CI 会跑同一套检查。
