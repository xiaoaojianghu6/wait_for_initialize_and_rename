# Schema：目标决策上下文

本目录定义信息素法则中的**机器可检查单元**。

| 文件 | 作用 |
|------|------|
| `goal-decision-context.schema.json` | JSON Schema（Draft 2020-12）。包本体用 YAML 书写，校验前转成 JSON。 |

## 字段一句话

| 字段 | 含义 |
|------|------|
| `goal` | 这段工作要达成什么 |
| `decision.what/why` | 当前关键决策，以及为什么这样选 |
| `assumptions[]` | 仍被相信 / 可疑 / 已证伪的假设 |
| `rejected_alternatives[]` | 明确否决过的路，避免下一棒重踩 |
| `evidence` | 文件 / commit / PR / issue **指针**（不是粘贴大段内容） |
| `progress` | 已做 / 未做 |
| `known_mismatches` | 已知「叙事 ≠ 现实」 |
| `risks` | 已知风险 |
| `path_leases` | 路径占用租约 |
| `next_agent.must_read` | 下一棒必读路径 |
| `next_agent.must_verify_against_code` | 信任叙事前必须对照代码核验的项 |

## 刻意不做的事

- 不要求完整思维链。
- 不保证语义正确——只保证「字段齐、指针在、租约不打架、过期包被标记」。
