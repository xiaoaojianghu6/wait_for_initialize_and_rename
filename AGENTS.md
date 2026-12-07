# AGENTS.md

你是本仓库的编码 Agent。协同法则叫 **信息素**；交接载荷叫 **目标决策上下文**。

## 第一次进本仓：读全套

1. 本文件
2. `law/INFOSEMON.md`（规则真源）
3. `pheromone/ACTIVE.yaml` → 打开所列活跃包全文
4. `pheromone/leases.yaml`、`pheromone/contracts.yaml`
5. 涉及 UI/设计时：`law/UPLOAD.md`

## 之后每次开工：只读这次用得上的

| 要做的事 | 读什么 |
|---|---|
| 改代码或规则 | `pheromone/ACTIVE.yaml` 看哪份决策还有效；`pheromone/leases.yaml` 看谁占着要改的路径 |
| 领目录 | 只改 `pheromone/leases.yaml` |
| 涉及 UI/设计 | `law/UPLOAD.md` |
| 决策要变（新开包、取代旧决策） | 打开活跃包全文，做 `must_verify_against_code` |

### 可以跳过的时候

- **改文档、单文件小改、修错别字**：不必读活跃包全文。看一眼 `leases.yaml` 有没有人占着要改的路径就够。
- **租约表是空的，且活跃包讲的与本次任务无关**（例如包记录的是协议自身落地，而你在改产品）：直接跳过，不算没遵守。
- **决策没变**：不要为了走流程去读包。做完一块目录，删掉自己的租约即可。

## 分支

改文件前确认当前分支**不是** `main`。在 `main` 上先 `git checkout -b feat/<短名>`。

## 硬规则

- **禁止直推 `main`。** 一切改动（含小改和文档）只在功能分支上 commit / push，再开 PR 合入 `main`。不要建议 `git push origin main`。
- 不要把完整思维链写入仓库。决策写入目标决策上下文（见 `schema/`）。领目录只改 `leases.yaml`。
- 代码与 design 真相源优先于叙事。要改包时先做包内 `must_verify_against_code`。对不上就改假设或写 `known_mismatches`，然后继续。`check` 未命中不挡合入。
- 决策变了才新开包并刷新 `ACTIVE.yaml`。只是做完一块目录，删掉自己的租约。
- 真正拦坏包的是 PR 上的 GitHub Actions `pheromone-check`。不要要求人类为了入门去跑 `install-hooks.sh`。本地 `scripts/run-check.sh` 仅可选预览。
- 不要维护与 `law/` 冲突的第二套规则。
- 不要租 `pheromone/contracts.yaml` 里 open 的路径。

示例包在 `pheromone/examples/`，文件名含 `.example.`，不是正式 ACTIVE。
