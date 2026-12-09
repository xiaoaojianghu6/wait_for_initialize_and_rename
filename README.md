# 冰岩黑客松 · 华科校园地图（地利 + 人和）

> 三人 × 本地 Agent × 同一 Git 仓。决策写成可检查的包，目录占用写在另一张短表上。  
> 演示脚本（当天按这个走）：[`docs/DEMO.md`](docs/DEMO.md)  
> 待办与谁卡着：[`docs/TODO.md`](docs/TODO.md)｜开发者模式（在页面上改数据）：[`docs/DEV_MODE.md`](docs/DEV_MODE.md)

评委路径：本 README → `product/README.md`（PRD）→ `docs/STATUS.md`（现状）→ `law/INFOSEMON.md` → `pheromone/packets/`。

## 这是什么

补齐 HUSToday 没有的两层：**地利**（人与地点的关系与引导：分类上色的校园地图、
步行/骑行导航、自建 POI 库、同学标注）和**人和**（人与人的规则检索匹配）。
天时（课表、热点）只读冰岩接口不重做。差异化靠数据精细化，功能叠加在数据之上。

产品代码在 `src/`，校园数据在 `campus/`（OSM 离线快照 + 人工标注 + 自建 POI，全部带来源）。
协同层把协同写成可审查的层级：

| 中文术语 | 含义 |
|----------|------|
| 信息素 | 整套协同法则。痕迹留在仓库里，不共享各人本机的会话 |
| 目标决策上下文 | 一次决策交接：目标、决策、假设、否决、证据、下一棒核验 |

我们不声称已经解决 Agent 上下文对齐。硬检查只拦会写坏仓库的情况：证据文件缺失、取代链断开、两人占同一目录、交班文件被独占。过期租约和核验没对上只打印，不挡提交。失败模式见 `law/FAILURE_MODES.md`。

## 从哪看起

- 产品需求：`product/README.md`（PRD）
- 项目现状与待办：`docs/STATUS.md`
- 实现与代码：`src/`（地图 `src/map/`、匹配 `src/matching/`、页面 `src/app/`）
- 如何部署：见下文
- 协同法则：`law/INFOSEMON.md`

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

环境要求：Node 22+、pnpm。地图与匹配功能都不需要 key，数据构建全程离线（仓库自带 OSM 快照）。
只有「活动与热帖」需要冰岩开放平台的 key（`BINGYAN_API_KEY` 写进 `.env.local`，不提交）；
没有 key 也能跑，活动面板会显示「先跑 pnpm events:sync」。

```bash
pnpm i          # 装依赖
pnpm seed       # 离线构建校园数据（建筑/路网/地点/POI），核对关键数字
pnpm demo       # 起开发服务器（默认 3000，被占自动往后找），打印四条演示深链
pnpm annotations:export  # 把地图上标的点导出成 yaml，确认后合并进 campus/pois.yaml
pnpm events:sync         # 拉冰岩热帖与羽球活动（需要 key），落到地点与时间写 campus/events.json
```

访问 `http://localhost:3000`。手机同 Wi-Fi 用 `pnpm dev --hostname 0.0.0.0 --port 3000`
后访问 `http://<局域网IP>:3000`。演示深链形如
`/?from=南大门&to=南二舍电动车充电棚`，打开即预设起终点并算路线。

生产构建：`pnpm build && pnpm start`。

人和层（人与人匹配）跟地利在同一仓库里，演示数据与闭环这样跑：

```bash
pnpm renhe:seed   # 写入演示信息卡、条目与对接记录到 data/（含联系方式，不进 git）
pnpm renhe:demo   # 不联网、不需要任何 key，走一遍发布 → 匹配 → 申请 → 确认 → 联系方式
pnpm dev --port 3000   # 打开 http://localhost:3000/match
```

已知限制：
- 底图瓦片与字体来自 openfreemap.org（远程），断网时底图画不出，校内建筑/路网/POI 仍可用
- 自建 POI 多数无精确坐标，挂锚点建筑落点，note 标「位置近似，待实地核实」
- 活动面板的数据靠公开帖子文本匹配地点，60 条热帖目前只落地点 7 条；羽球接口
  （唯一带场地与起止时间的源）当前上游 503，通了自动变成活动的主力数据
- 室内教室级导航未做（学校平面图锁在 ArcGIS token 后）；东九楼 A/B/C/D 只有别名无栋级轮廓
- 标注匿名自报，未接统一认证；运行时标注存 `campus/annotations.json`（不进 git）
- 喻家湖那块（附中正上方）靠开发者模式标线裁的，裁切线在 `campus/cuts.json`，改线要重跑 `pnpm campus:build`
- 人和与地利在同一分支、同一个服务里；开发者模式的改动只会落在起服务那个仓库目录（面板上写着是哪个）；
- 人和的 `data/`（演示条目、含虚构联系方式）不进仓库，换 checkout 后 `pnpm seed` 会顺手种一遍；
  面板顶部会显示目标目录，`/api/health` 返回 `{app:"dili", root:"云端仓库"}`，用它确认端口上是哪个应用

`scripts/run-check.sh` 只检查信息素包与租约，与应用是否可运行无关，不是部署步骤。

## 协议自举链（不是产品开发痕迹）

`packets/gdc-20261206-001` → `002` → `003` 记录的是**本仓库法则自身落地**的决策：令牌真相源、核对假设、租约与决策拆开。这是协议自举，不是事后编的产品故事，也不假装已经在产品开发中跑过一轮。

| 包 | 状态 | 发生了什么 |
|----|------|------------|
| `gdc-20261206-001` | superseded | 令牌文件定为颜色真相源。当时假设 src 里有旧色要扫 |
| `gdc-20261206-002` | superseded | 打开 src，没有色值。假设标成 falsified，扫除推迟 |
| `gdc-20261206-003` | active | 租约从决策包拆出；骨架阶段仍有效的产品约束写在本包 |
| `gdc-20261208-001` | active | 地利产品包（与 003 并行）：数据地基、分类上色、POI 库、seed/demo |

下一棒读 `ACTIVE` → 活跃包。`pheromone/examples/` 仍是虚构示例，不进 ACTIVE。

## 机械检查查什么

真正拦坏包合进 `main` 的是 GitHub Actions：**`pheromone-check`**（PR 必过）。仓库里的 `scripts/run-check.sh` 由 CI 调用；本地可选跑，**不是**入门门槛，也**不必**安装 Git hooks。

拦住合入的：决策包 / leases / contracts 的 schema、活跃包的 `exists` 路径、ACTIVE 与 active 包一致、`supersedes` 断链或成环、未过期租约冲突、独占 open 路径。

不拦合入的：过期租约、`check` 未命中、watch 路径提醒、包过长。

不检查的：决策对不对，人有没有读 `how`。

## 队友怎么加入

见 `docs/TEAM_PLAYBOOK.md`。不要 fork。以 Collaborator 身份 clone → **立刻** `git checkout -b feat/<短名>` → 让自己的 Agent 读 `AGENTS.md` / `law/INFOSEMON.md` 初始化本仓。日常小改也只推自己的分支再开 PR，不要推 `main`。
