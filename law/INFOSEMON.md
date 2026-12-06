# 信息素法则（Law）

> 本文件属于**稳定层**：评委与队友应能读懂；日常开发**很少改**。改法则需单独 PR，并更新 `schema_version` 迁移说明。

## 1. 问题

三人各带本地 Coding Agent，对同一 Git 仓库推进。Agent 上传的通常是**结果**（diff / 文件），缺失对方会话里的目标、决策、假设与否决项。下一棒 Agent 无法读取上一棒的隐藏状态 → **信息不对齐**。

这不是「写个交接待办」就能消解的问题。人类团队里，共同基础是持续修复的过程（见 `docs/DESIGN.md`）；在 Agent 场景下更难，因为私有上下文默认不可见。

本仓库**不声称解决**对齐。本法则给出一个**可检查的协议**，专门压低一组可枚举失败模式（见 `FAILURE_MODES.md`）。

## 2. 核心隐喻：信息素 = 环境痕迹

在群体智能中，stigmergy（间接协调）指个体通过**修改共享环境**留下痕迹，其他个体读取痕迹再行动——无需共享内部状态。

映射到本仓：

| 生物学 / CS 概念 | 本仓库对应 |
|------------------|------------|
| 环境 | Git 仓库 |
| 信息素痕迹 | 「目标决策上下文」包（结构化 YAML） |
| 浓度 / 新鲜度 | `status` + `ACTIVE.yaml` + `supersedes`（过期须被取代，不可默默堆叠） |
| 个体内部状态 | 本机 Agent 聊天记录（**不**进仓，也不要求倾倒思维链） |

## 3. 统一术语

- **信息素（法则名）**：整套协同法则与协议。
- **目标决策上下文（包载荷名）**：一次交接的结构化单元。可表现为「交接待办」，但对外统一称目标决策上下文，不称「memo / diary / todo  alone」。

## 4. 分层（评委一眼能看懂）

```
law/          稳定协议（本文件 + 上传规则 + 失败模式）
schema/       机器可检查字段
pheromone/    实例包 + ACTIVE 索引
ownership/    路径租约说明
adapters/     各本地 Agent 的薄入口（不复制法则）
scripts/      机械检查（能查的查，不能查的写清楚）
```

## 5. 交接时必须为真的命题（Basic Compact）

每一次声称「可交接」时，作者与 Agent 承诺：

1. **有且仅有**当前相关的 `active` 包被列在 `pheromone/ACTIVE.yaml`。
2. 包满足 `schema/goal-decision-context.schema.json`。
3. `evidence.files` 里标记 `exists` 的路径在仓库中真实存在；`planned` 可以尚不存在。
4. `path_leases` 与 `ACTIVE.yaml` 中的租约一致，且**不与其他 active 租约路径冲突**。
5. `next_agent.must_verify_against_code` 至少一项，且引用的 `assumption_id` 存在于本包。
6. **代码优先于叙事**：若核对发现冲突，下一棒必须先改包状态（`known_mismatches` / `assumptions.status` / `supersede`），再继续改功能。
7. 过期或被取代的包：`status: superseded` 或 `closed`，并在新包 `supersedes` 中指向旧 id；**禁止**只追加新日记却让旧 active 残留。

## 6. 工作循环（工程师 + Agent）

1. 拉最新 `main` / 当前功能分支。
2. 读 `pheromone/ACTIVE.yaml` → 打开所列 active 包。
3. **先执行** `must_verify_against_code`（对照代码，不对照聊天记忆）。
4. 领取或续租路径（更新租约；冲突则停下对齐）。
5. 开发；改设计资产则遵守 `UPLOAD.md`。
6. 结束本段工作前：更新或 supersede 目标决策上下文包，并刷新 `ACTIVE.yaml`。
7. 跑 `python scripts/check-pheromone.py`；通过后再提交 / 开 PR。

## 7. 本地 Agent 如何「遵循」

Clone **不会**自动安装 Git hooks。每人执行一次 `scripts/install-hooks.sh`。

各工具通过根目录薄适配器加载本法则：

- `AGENTS.md`
- `CLAUDE.md`
- `.cursor/rules/infosemon.mdc`
- `.github/copilot-instructions.md`

适配器只指向本文件与 ACTIVE，**禁止**在适配器里维护第二份互相漂移的规则副本。
