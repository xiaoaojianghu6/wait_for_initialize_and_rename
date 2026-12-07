# pheromone/ — 实例层

| 路径 | 作用 |
|------|------|
| `ACTIVE.yaml` | 活跃决策包的 id。不写租约 |
| `packets/` | 正式包 `gdc-YYYYMMDD-NNN.yaml` |
| `leases.yaml` | 目录占用。全仓只此一份。结构见 `schema/leases.schema.json` |
| `contracts.yaml` | open 不能独占；watch 可以租，检查会提醒。结构见 `schema/contracts.schema.json` |
| `examples/` | 虚构示例，文件名含 `.example.`，不进 ACTIVE |

当前正式链（**协议自举**，不是产品开发流水）：`gdc-20261206-001` → `002` → `003`（活跃）。并行活跃：`gdc-20261207-001`（PPIO / Claude Code 调用入口，见 `docs/PPIO.md`），不取代 `003`。下一棒只读 ACTIVE 列出的包。

新开包的时机是决策变了。复制最接近的示例，改字段，放进 `packets/`，更新 `ACTIVE.yaml`，跑检查。只是领目录的话，改 `leases.yaml` 一行。产品级目标决策上下文等选题锁定后再开并行包；在那之前以 `003` 为准。
