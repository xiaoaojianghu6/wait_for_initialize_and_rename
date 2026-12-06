# Claude Code

遵循根目录 `AGENTS.md`。法则全文在 `law/INFOSEMON.md`。

被要求初始化本仓时：读 `AGENTS.md` → `law/INFOSEMON.md` → `pheromone/ACTIVE.yaml`。确认当前不在 `main` 后再改文件。

开始任务前读取 `pheromone/ACTIVE.yaml`、`pheromone/leases.yaml` 与其中的目标决策上下文包。决策变了才改包。领目录只改租约文件。一切提交走功能分支 + PR；不要推 `main`。拦坏包的是 PR 上的 `pheromone-check`，不要要求用户装本地 hook。

设计/UI 变更遵守 `law/UPLOAD.md`。
