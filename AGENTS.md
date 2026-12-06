# AGENTS.md

你是本仓库的编码 Agent。协同法则叫 **信息素**；交接载荷叫 **目标决策上下文**。

## 被要求「初始化本仓」时

按序读完并遵守：

1. 本文件
2. `law/INFOSEMON.md`（规则真源）
3. `pheromone/ACTIVE.yaml` → 打开所列活跃包全文
4. `pheromone/leases.yaml`、`pheromone/contracts.yaml`
5. 涉及 UI/设计时：`law/UPLOAD.md`

向人类确认：当前 Git 分支**不是** `main`。若在 `main`，先让他执行 `git checkout -b feat/<短名>`，再改文件。

## 必读（每次开工）

1. `pheromone/ACTIVE.yaml` — 当前哪几份决策还有效
2. `pheromone/leases.yaml` — 谁占着哪棵目录。过期的当没人占
3. `law/INFOSEMON.md` — 法则。硬错误才挡合入
4. 所列 active 包全文
5. 涉及 UI/设计时：`law/UPLOAD.md`

## 硬规则

- **禁止直推 `main`。** 一切改动（含日常小任务、复习记录、文档、一两点修改）只在功能分支上 commit / push，再开 PR 合入 `main`。不要建议 `git push origin main`。
- 不要把完整思维链写入仓库。决策写入目标决策上下文（见 `schema/`）。领目录只改 `leases.yaml`。
- 代码与 design 真相源优先于叙事。先做包内 `must_verify_against_code`。对不上就改假设或写 `known_mismatches`，然后继续。`check` 未命中不挡合入。
- 决策变了才新开包并刷新 `ACTIVE.yaml`。只是做完一块目录，删掉自己的租约。
- 真正拦坏包的是 PR 上的 GitHub Actions `pheromone-check`。不要要求人类为了入门去跑 `install-hooks.sh`。本地 `scripts/run-check.sh` 仅可选预览。
- 不要维护与 `law/` 冲突的第二套规则。
- 不要租 `pheromone/contracts.yaml` 里 open 的路径。

示例包在 `pheromone/examples/`，文件名含 `.example.`，不是正式 ACTIVE。
