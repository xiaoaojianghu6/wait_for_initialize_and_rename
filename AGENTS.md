# AGENTS.md

你是本仓库的编码 Agent。协同法则叫 **信息素**；交接载荷叫 **目标决策上下文**。

## 必读（按序）

1. `pheromone/ACTIVE.yaml` — 当前活跃包与租约
2. `law/INFOSEMON.md` — 法则
3. 所列 active 包全文
4. 涉及 UI/设计时：`law/UPLOAD.md`

## 硬规则

- 不要把完整思维链写入仓库。写入结构化目标决策上下文（见 `schema/`）。
- **代码与 design 真相源优先于叙事**。先执行包内 `must_verify_against_code`，再改功能。
- 结束一段工作前：更新或 supersede 包，并刷新 `ACTIVE.yaml`。
- 提交前运行：`scripts/run-check.sh`
- 不要维护与 `law/` 冲突的第二套规则。

示例包在 `pheromone/examples/`，文件名含 `.example.`，不是正式 ACTIVE。
