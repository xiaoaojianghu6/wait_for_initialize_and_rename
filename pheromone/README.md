# pheromone/ — 信息素实例层

这里存放**目标决策上下文**包的实例，以及当前活跃索引。

| 路径 | 作用 |
|------|------|
| `ACTIVE.yaml` | 当前活跃包与路径租约索引（下一棒第一站） |
| `packets/` | 正式包（`gdc-YYYYMMDD-NNN.yaml`） |
| `examples/` | 示例包（文件名含 `.example.`，**不是**正式 ACTIVE） |

新建包：复制 `examples/` 中最接近的示例 → 改字段 → 放入 `packets/` → 更新 `ACTIVE.yaml` → 跑检查脚本。
