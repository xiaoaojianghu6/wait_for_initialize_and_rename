# 冰岩黑客松 · 信息素仓库骨架

> 三人 × 本地 Agent × 同一 Git 仓。决策写成可检查的包，目录占用写在另一张短表上。  
> 评委路径：本 README → `law/INFOSEMON.md` → `docs/DESIGN.md` → `pheromone/packets/`（001 → 002 → 003）。

## 这是什么

本仓库是比赛用的协作骨架（产品代码在 `src/` 落地）。它把协同写成可审查的层级。

| 中文术语 | 含义 |
|----------|------|
| 信息素 | 整套协同法则。痕迹留在仓库里，不共享各人本机的会话 |
| 目标决策上下文 | 一次决策交接：目标、决策、假设、否决、证据、下一棒核验 |

我们不声称已经解决 Agent 上下文对齐。硬检查只拦会写坏仓库的情况：证据文件缺失、取代链断开、两人占同一目录、交班文件被独占。过期租约和核验没对上只打印，不挡提交。失败模式见 `law/FAILURE_MODES.md`。

## 从哪看起

- 实现与代码：`src/`（实现说明；可运行代码落地后也在这里）
- 产品需求：`product/README.md`（PRD；选题锁定后填写）
- 如何部署：见下文。目前还没有可部署产物
- 协同法则：`law/INFOSEMON.md`，评委路径见文首

本仓在协同层之外，包含产品代码、部署说明与 PRD 这套目录。

## 目录

```
law/           法则、失败模式、上传规则
schema/        决策包、leases、contracts 的 JSON Schema（1.1）
pheromone/     packets/、ACTIVE.yaml、leases.yaml、contracts.yaml
ownership/     租约怎么领
design/        UI 令牌与导出约定
adapters/      各工具入口为何存在
scripts/       CI 用的机械检查与可选本地脚本
docs/          SETUP、队友手册、设计说明
src/           应用代码与实现说明
product/       PRD；可选的流程图与原型图
```

领一个目录只改 `pheromone/leases.yaml`。决策没变，不要新开包，也不要改 `ACTIVE.yaml`。

## 如何部署

目前还没有可部署产物。选题锁定、可运行程序在 `src/` 落地之后，请在本节写清：

- 环境要求（运行时、依赖、必要配置）
- 构建与启动命令
- 访问方式（本地地址、部署目标或发布包）
- 已知限制

在那之前，不要把本仓库的协同检查脚本当成产品部署步骤。本地或 CI 跑 `scripts/run-check.sh` 只检查信息素包与租约，与应用是否可运行无关。

## 协议自举链（不是产品开发痕迹）

`packets/gdc-20261206-001` → `002` → `003` 记录的是**本仓库法则自身落地**的决策：令牌真相源、核对假设、租约与决策拆开。这是协议自举，不是事后编的产品故事，也不假装已经在产品开发中跑过一轮。

| 包 | 状态 | 发生了什么 |
|----|------|------------|
| `gdc-20261206-001` | superseded | 令牌文件定为颜色真相源。当时假设 src 里有旧色要扫 |
| `gdc-20261206-002` | superseded | 打开 src，没有色值。假设标成 falsified，扫除推迟 |
| `gdc-20261206-003` | active | 租约从决策包拆出；骨架阶段仍有效的产品约束写在本包。选题锁定后再开并行产品包 |

下一棒只读 `ACTIVE` → `003`。`pheromone/examples/` 仍是虚构示例，不进 ACTIVE。

## 机械检查查什么

真正拦坏包合进 `main` 的是 GitHub Actions：**`pheromone-check`**（PR 必过）。仓库里的 `scripts/run-check.sh` 由 CI 调用；本地可选跑，**不是**入门门槛，也**不必**安装 Git hooks。

拦住合入的：决策包 / leases / contracts 的 schema、活跃包的 `exists` 路径、ACTIVE 与 active 包一致、`supersedes` 断链或成环、未过期租约冲突、独占 open 路径。

不拦合入的：过期租约、`check` 未命中、watch 路径提醒、包过长。

不检查的：决策对不对，人有没有读 `how`。

## 队友怎么加入

见 `docs/TEAM_PLAYBOOK.md`。不要 fork。以 Collaborator 身份 clone → **立刻** `git checkout -b feat/<短名>` → 让自己的 Agent 读 `AGENTS.md` / `law/INFOSEMON.md` 初始化本仓。日常小改也只推自己的分支再开 PR，不要推 `main`。
