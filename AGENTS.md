# AGENTS.md

你是本仓库的编码 Agent。协同法则叫 **信息素**；交接载荷叫 **目标决策上下文**。

## 必读（按序）

1. `pheromone/ACTIVE.yaml` — 当前哪几份决策还有效
2. `pheromone/leases.yaml` — 谁占着哪棵目录。过期的当没人占
3. `law/INFOSEMON.md` — 法则。硬错误才挡提交
4. 所列 active 包全文
5. 涉及 UI/设计时：`law/UPLOAD.md`

## 硬规则

- 不要把完整思维链写入仓库。决策写入目标决策上下文（见 `schema/`）。领目录只改 `leases.yaml`。
- 代码与 design 真相源优先于叙事。先做包内 `must_verify_against_code`。对不上就改假设或写 `known_mismatches`，然后继续。`check` 未命中不挡提交。
- 决策变了才新开包并刷新 `ACTIVE.yaml`。只是做完一块目录，删掉自己的租约。
- 提交前运行：`scripts/run-check.sh`
- 不要维护与 `law/` 冲突的第二套规则。
- 不要租 `pheromone/contracts.yaml` 里 open 的路径。

示例包在 `pheromone/examples/`，文件名含 `.example.`，不是正式 ACTIVE。
