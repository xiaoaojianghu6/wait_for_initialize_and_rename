# adapters/ — 本地 Agent 薄入口说明

本目录解释「为何根目录有多份说明文件」。**规则本体只在 `law/`**；适配器禁止复制一份会漂移的全文。

| 入口文件 | 工具 |
|----------|------|
| `/AGENTS.md` | 通用（agents.md 约定） |
| `/CLAUDE.md` | Claude Code |
| `/.cursor/rules/infosemon.mdc` | Cursor |
| `/.github/copilot-instructions.md` | GitHub Copilot |

租约和共享缝不在这些入口里各写一份。看 `pheromone/leases.yaml` 和 `pheromone/contracts.yaml`。

改协同规则：只改 `law/` 与 `schema/`，然后开 PR。不要只改某一个适配器。

被要求初始化本仓时：指向根目录 `AGENTS.md`（再读 `law/INFOSEMON.md`）。不要另写一套「必须装 hook」的说明。
