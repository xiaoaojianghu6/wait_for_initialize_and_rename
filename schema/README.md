# Schema

决策包、目录租约、共享缝都有 JSON Schema（Draft 2020-12）。YAML 书写，校验前转成 JSON。当前 `schema_version` 为 **1.1**。

| 文件 | 作用 |
|------|------|
| `goal-decision-context.schema.json` | 目标决策上下文包 |
| `leases.schema.json` | `pheromone/leases.yaml` |
| `contracts.schema.json` | `pheromone/contracts.yaml` |

三份 schema 同等机械校验：`schema_version` 必须是 `"1.1"`，字段与类型不合格则检查失败。

## 1.0 → 1.1

1.0 把 `path_leases` 放在决策包里，并要求与 `ACTIVE.yaml` 再抄一份。领一次目录要改两处。1.1 删掉这个字段。租约只在 `pheromone/leases.yaml`，并有独立 schema。

`must_verify_against_code` 增加可选 `check`（`contains` / `absent` + 路径 + 正则）。脚本执行正则，不执行 shell。未命中只警告。

## 决策包字段

| 字段 | 含义 |
|------|------|
| `goal` | 这段工作要达成什么 |
| `decision.what/why` | 当前关键决策，以及为什么这样选 |
| `assumptions[]` | 仍被相信 / 可疑 / 已证伪 |
| `rejected_alternatives[]` | 否决过的路 |
| `evidence` | 文件 / commit / PR 指针 |
| `progress` | 已做 / 未做 |
| `known_mismatches` | 已知叙事和仓库对不上 |
| `risks` | 已知风险 |
| `next_agent.must_read` | 下一棒必读 |
| `next_agent.must_verify_against_code` | 信任叙事前要对照的代码。`how` 必填，`check` 可选 |

目录占用与共享缝不在决策包 schema 里，见同目录的 `leases.schema.json` / `contracts.schema.json` 与 `ownership/PATH_LEASES.md`。
