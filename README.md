# 冰岩黑客松 · 信息素仓库骨架

> 三人 × 本地 Agent × 同一 Git 仓：**用可检查的「目标决策上下文」降低交接不对齐。**  
> 评委 3 分钟路径：本 README → `law/INFOSEMON.md` → `docs/DESIGN.md` → `pheromone/examples/`。

## 这是什么

本仓库是比赛用的**开源协作骨架**（产品功能代码在 `src/` 落地）。它把协同法则写成可审查的层级，而不是一句「请写好交接」。

| 中文术语 | 含义 |
|----------|------|
| **信息素** | 整套协同法则（stigmergy：痕迹留在环境/仓库里） |
| **目标决策上下文** | 一次交接的结构化载荷（目标、决策、假设、证据、租约、下一棒核验项） |

我们**不声称**「已解决」Agent 上下文对齐。我们提供一个**可检查协议**，针对：私有聊天不可见、叙事与代码漂移、过期日记、路径并发、设计资产双真相、hooks 未安装等失败模式（`law/FAILURE_MODES.md`）。

## 目录层级

```
law/           稳定协议：法则、失败模式、上传规则
schema/        目标决策上下文的 JSON Schema
pheromone/     ACTIVE 索引 + packets/ + examples/
ownership/     路径租约说明
design/        UI/令牌真相源与导出约定
adapters/      说明各工具入口为何存在
scripts/       机械检查与 hook 安装
docs/          SETUP、队友手册、评委向设计说明
src/           应用代码（正式开发时填写）
AGENTS.md 等   本地 Agent 薄适配器（只指向 law，不复制法则）
```

## 一个包里有什么

- **goal / decision**：做什么、为什么
- **assumptions / rejected_alternatives**：仍信什么、否决过什么
- **evidence**：文件/提交/PR 指针（非长文粘贴）
- **progress / known_mismatches / risks**
- **path_leases**：谁占用哪些路径
- **next_agent.must_read / must_verify_against_code**：下一棒必读与**对照代码**的核验（代码优先于叙事）

## 机械检查查什么

```bash
./scripts/install-hooks.sh   # 每人本地一次（hooks 不会随 clone 自动出现）
./scripts/run-check.sh
```

自动检查：schema 必填字段、`exists` 路径是否存在、ACTIVE 与 active 包一致、租约是否冲突、`must_verify` 是否引用真实假设。  
**不**检查：决策是否正确、Agent 是否真的执行了核验。

## 队友怎么加入

见 `docs/TEAM_PLAYBOOK.md`。不要 fork，以 Collaborator 身份 clone 本仓库，并在本机执行一次 `./scripts/install-hooks.sh`。

## 设计依据（短）

间接协调与环境痕迹（stigmergy）、人类交接中的共同基础修复、长上下文「中间丢失」、分层记忆与跨 Agent 版本化上下文、以及「不共享内部状态、只交换结构化物」的 Agent 协作哲学。展开与引用：`docs/DESIGN.md`。
