# HUSTmap V1.0 源审计

日期：2026-12-09。范围：分支检查、历史比较、现有地图代码/数据/接口/测试审计、复用评估与技术可行性。**本阶段未实现新功能、未改业务逻辑、未合并历史分支、未提交或推送。**

标注约定：

- **【代码事实】** 从当前 `mapnew` 工作树或 Git 对象直接读到。
- **【运行事实】** 本轮实际执行命令或 HTTP 请求观察到。
- **【推断】** 根据代码结构判断，未做产品用户研究。
- **【未验证】** 缺证据，不能当作已成立。

---

## 0. 结论摘要

| 问题 | 结论 |
|---|---|
| 最适合作为 HUSTmap V1.0 基础 | `origin/main` @ `80aaadb`；本地 `main` 落后 112 个提交，不能直接用 |
| 是否已有最完整地图能力 | 是，`origin/main` 已包含 `feat/mvp-map` 全部地图提交，以及人和产品线 |
| 是否存在远端未合并地图分支 | **否**。`mvp-map`、`renhe`、`renhe-matching-v02` 均为 `origin/main` 祖先 |
| 是否存在未合并的人和 V0.2 能力 | **代码不在主干**：仅历史提交/独立分支有 V0.2 strategies/spec/taxonomy；主干是较早的人和实现。相关未提交改动只在 `renhe-v02` Worktree |
| 最适合直接沿用的地图基础 | MapLibre 初始化、边界、建筑/POI/道路图层、搜索、坐标转换、A* 路网、开发者数据修订 |
| 必须先重做的部分 | 社区贡献的提交/审核/发布/历史模型、可信身份与权限、并发安全的存储、地图数据动态更新入口 |
| 可直接沿用的部分 | 大部分地图展示与导航；部分数据构建、标签、样式令牌 |
| 像素风/2.5D 是否可行 | 可行，但需要新增原创素材生产与缩放分层；MapLibre 5 能承载图片/符号及少量 3D，不应更换地图引擎 |
| 最需要产品负责人决策 | 贡献审核与身份、数据真相源、地图开放范围、游戏化诚信、电动车规则来源、视觉资产预算 |

**总体判断：可以直接复用现有地图“查看 + 搜索 + 导航 + 开发者维护”能力，但不能把当前开发者工具误认为社区共建系统。HUSTmap V1.0 的核心增量是数据写入治理，而不是再做一个地图渲染器。**

---

## 1. 项目现状

### 1.1 技术栈

【代码事实】`package.json`：

- Next.js 15（App Router，当前锁定 `^15.1.0`，实际已安装 15.5.29）
- React 19、TypeScript 5.7（实际 5.9.3）、Tailwind CSS 4
- MapLibre GL 5（实际 5.24.1）
- Node 端仅用文件系统 JSON/YAML；`js-yaml` 解析、`polygon-clipping` 裁切
- 测试：Node 内置 `node:test` + `tsx`
- 无数据库、无 ORM、无登录框架、无 Redis、无队列

### 1.2 运行方式与生产构建

- `pnpm dev` / `next dev`
- `pnpm build` + `pnpm start`
- 数据：`campus/*.json` 为构建产物，`campus/*.yaml` 为人维护源，`campus/annotations.json`、`campus/notes.json` 为运行时文件
- 人和数据：`data/renhe.json`（`RENHE_DATA_DIR` 可指定目录）
- 地图底图：远端 OpenFreeMap positron `https://tiles.openfreemap.org/styles/positron`；字体也来自远端

【运行事实】本轮 `next start --hostname 127.0.0.1 --port 3200` 启动，`/api/health` 返回 `{"app":"dili","root":"...\\mapnew"}`，地图 API 正常。

### 1.3 现有地图架构

```mermaid
flowchart TD
    UI["src/components/MapView.tsx<br/>3601 行客户端组件"] --> REG["src/map/layers/registry.ts<br/>图层声明表"]
    UI --> FILT["src/map/layers/filters.ts<br/>分类/轮廓过滤"]
    UI --> LIB["src/map/labels.ts<br/>标签层级与占位排序"]
    UI --> GEO["src/map/locate/geo.ts<br/>GCJ-02→WGS-84"]
    UI --> ROUTE["src/map/graph/route.ts<br/>A* 寻路"]
    REG --> API1["/api/buildings /api/ways /api/places/all<br/>/api/events /api/bus"]
    ROUTE --> G["campus/graph.json"]
    API1 --> CORE["src/core/campus-data.ts<br/>构建产物只读"]
    CORE --> BUILD["scripts/build-campus.ts<br/>OSM+标注+POI+edits→JSON"]
    BUILD --> SRC[("campus/osm.xml.gz<br/>annotations.yaml<br/>pois.yaml<br/>edits.yaml<br/>labels.yaml")]
    UI --> ANN["/api/annotations<br/>campus/annotations.json"]
    UI --> NOTE["/api/notes<br/>campus/notes.json"]
    UI --> DEV["/api/dev/edit<br/>仅开发环境"]
    DEV --> BUILD
```

要点：

- `MapView.tsx` 是单体客户端组件：地图初始化、图层面板、搜索、导航、活动、留言、标注、我的车、开发者模式、建筑表单都在同一文件（3601 行）。
- 图层由 `registry.ts` 声明，`MapView` 遍历 `allLayers()` 动态 `addSource/addLayer`，这为后续增加“社区数据图层”提供了结构上的插入点。
- 地图底图被隐藏建筑填充，校园自有建筑/图例覆盖在其上；校外由遮罩填充。
- 地图是有界的：服务端 `/api/route` 校验 `graph.json.bbox`，学校外部直接 400；地图 `maxBounds` 也锁在校园边界外扩。

---

## 2. 历史版本差异

### 2.1 Git 审计实际输出

【运行事实】`git status --short --branch`：

```text
## feat/v1s-product-discussion...origin/feat/v1s-product-discussion
```

主工作区干净，无未提交修改。

【运行事实】`git branch -avv` 关键结果：

```text
* feat/v1s-product-discussion  edee1fb [origin/feat/v1s-product-discussion]
  main                          509f03c [origin/main: behind 112]
+ feat/renhe-matching-v02       e053b50 (renhe-v02 独立 Worktree)
+ preview/mvp-latest-20261209   80aaadb (mvp-latest 独立 Worktree)
  remotes/origin/main           80aaadb
```

【运行事实】`git worktree list`：三个 Worktree（主工作区、mvp 预览、人和 V0.2），全部互相隔离。

【运行事实】`git fetch origin --prune`：失败 `Could not connect to github.com:443`；审计使用本机已有的远端跟踪引用，不声称已取得远端最新。

### 2.2 分支关系（【运行事实】`git merge-base --is-ancestor`）

- `feat/v1s-product-discussion` → `origin/main`：**是祖先**
- `origin/feat/mvp-map` → `origin/main`：**是祖先**
- `origin/feat/renhe-matching-v02` → `origin/main`：**是祖先**
- `origin/feat/renhe` → `origin/main`：**是祖先**

结论：**没有任何远程分支含有 `origin/main` 未包含的地图提交**。历史地图工作事实上都已并入主干。

### 2.3 分支差异要点

| 比较 | 实际差异 |
|---|---|
| `origin/main..feat/v1s-product-discussion` | 0 个唯提交；`feat/v1s...` 是旧主干，不含主干后续 44 个提交 |
| `origin/main..origin/feat/mvp-map` | 0 个唯提交（2/0 为图统计），地图完整 |
| `origin/main..origin/feat/renhe-matching-v02` | 0 个唯提交；功能提交 `8b4b4c9`、`c22c345` 已作为祖先在主干历史中，但其 `strategies/`、`spec.ts`、`taxonomy.ts` 不在主干代码树 |
| `main..origin/main` | 本地 `main` 落后 112 个提交 |

【代码事实】`docs/STATUS.md` 明确记录：`feat/renhe-matching-v02` 以 ours 策略做过历史合并，署名/提交保留，代码树使用当时已上线的人和实现；V0.2 的三策略代码在“演示之后再逐块对照重做”。

【代码事实】主干 `src/matching/` 无 `strategies/`、`spec.ts`、`taxonomy.ts`、`scenes/templates.ts`；这些只存在于 `origin/feat/renhe-matching-v02` 和 `renhe-v02` Worktree 的未提交/分支工作。

### 2.4 最终选择及理由

**基础分支：`origin/main`；基础 commit：`80aaadb848c775f8709767422c272d65eae26acc`。**

理由（事实 + 推断）：

- 事实：它是唯一包含全部地图提交、并通过 PR #14 合并的版本。
- 事实：`feat/v1s-product-discussion` 是它之前的检查点，地图改动主要来自 `mvp-map` 并已合入。
- 事实：没有其他地方存在未合并的地图新提交。
- 推断：从 `main` 起新分支可以避免重新引入旧代码树差异（例如 `feat/v1s` 中已被取代的人和法律文件状态）。
- 限制：本地 `main` 过期，所以使用 `origin/main` 而不是 `main`。

### 2.5 值得迁移/关注的内容

| 内容 | 当前位置 | 是否应进入 HUSTmap V1.0 基础 |
|---|---|---|
| 人和 V0.2 三策略 | `origin/feat/renhe-matching-v02` / `renhe-v02` Worktree | **不进入本阶段**；与地图无关，且未在主干代码树。若未来需要，应单独另立产品决策 |
| V0.2 验收文档与隔离脚本 | `renhe-v02` Worktree 的 `docs/renhe/acceptance-v02/` | 不作为地图基础；HUSTmap 审计不复制它们 |
| 旧预览 Worktree | `mvp-latest` @ `80aaadb` | 仅作参考，不修改、不复用其未跟踪文件 |
| 开发者模式 | `src/components/MapView.tsx` + `/api/dev/*` | **可借鉴交互，但接口不能直接变为公共贡献 API** |

---

## 3. 新分支与 Worktree 结果

| 项目 | 实际值 |
|---|---|
| 新分支 | `mapnew` |
| 基础分支 | `origin/main` |
| 基础 commit SHA | `80aaadb848c775f8709767422c272d65eae26acc` |
| 新分支 HEAD SHA | `80aaadb848c775f8709767422c272d65eae26acc`（创建时） |
| Worktree 路径 | `C:\Users\Caesa\.codex\worktrees\hustmap-v1\mapnew` |
| 工作区初始状态 | 干净；无未提交修改 |
| 是否跟踪 `origin/main` | 是（`branch 'mapnew' set up to track 'origin/main'`） |
| 是否改 `main` / 其他分支 | 否 |
| 是否删除/重置分支 | 否 |
| 是否合并历史分支 | 否 |
| 是否推送 | 否 |

创建前 `git branch --list mapnew` 为空，目标路径不存在；未覆盖任何已有内容。

【运行事实】`node_modules` 在本 Worktree 不存在；为运行审计测试，从主工作区创建了本地 junction `mapnew/node_modules → C:\ws\wait_for_initialize_and_rename\node_modules`。这是未跟踪的本地开发链接，不进入 Git，也没有升级依赖。若要在其他机器复现测试，应正常执行 `pnpm install`。

---

## 4. 现有功能清单

状态含义：已完成 / 部分完成 / 未完成 / 仅有演示实现 / 未验证。

### 4.1 地图核心架构

| 功能 | 状态 | 证据 / 说明 |
|---|---|---|
| MapLibre 初始化 | 已完成 | `MapView.tsx:301-318`；`new maplibregl.Map`，`maxBounds` 使用边界外扩 |
| 视口与缩放控制 | 已完成 | `boundary.json` 的 `view/margin`、`zoom:15.4`、深链 `?lng=&lat=&z=` |
| 校园边界 | 已完成 | `campus/boundary.json`；`/api/boundary`；`MapView` 校外遮罩 |
| 建筑轮廓 | 已完成 | `campus/buildings.json` 733 个 feature；`/api/buildings` |
| 道路图层 | 已完成 | `campus/graph.json` 2536 节点/3045 边；`/api/ways` 只画两端都在校内的边 |
| 分类图层 | 已完成 | `src/map/category.ts` 8 类建筑 + 9 类 POI；`registry.ts` |
| 图层筛选 | 已完成 | `filters.ts`；`MapView` 图例筛选与 `setFilter` |
| 地点搜索 | 已完成（有限能力） | `src/map/places/search.ts`：名字/别名子串、口语削词、按距离排序；不是模糊搜索 |
| 地点别名 | 已完成 | `Place.aliases`；`campus/annotations.yaml` 中学院/宿舍别名 |
| 地点详情 | 已完成 | 建筑/生活点卡片，活动与留言标签；`MapView` 卡片区 |
| 浏览器定位 | 已完成（演示级） | `MapView.locate()`：`navigator.geolocation` → `gcj02ToWgs84` → 边界校验 |
| 坐标转换 | 已完成 | `src/map/locate/geo.ts`，迭代 GCJ-02→WGS-84；有测试 |
| 多比例尺展示 | 部分完成 | 只有 2D zoom 与四档楼名，不是独立多比例尺产品概念；无缩放档位视觉重构 |
| 2.5D 建筑 | 未完成 | 无 `fill-extrusion` / `pitch` / 建筑高度；`STATUS.md` 提到官方 OneMap 已有 2.5D，本项目没有 |

### 4.2 校园地图数据体系

【代码事实 / 运行事实】

| 数据 | 实际规模 | 来源与生成 |
|---|---|---|
| `campus/osm.xml.gz` | 616,530 B | OSM 离线快照（`build-campus.ts` 也可在线拉取） |
| `campus/boundary.json` | 4,441 B | OSM relation 10717498 + 水平裁切 + `cuts.json` |
| `campus/buildings.json` | 733 feature，733 唯一 id，382 有名，329 唯一名字 | OSM + `annotations.yaml` |
| `campus/places.json` | 577 条，577 唯一 id，577 有 source | OSM 名称、POI、`pois.yaml`、`edits.yaml` |
| `campus/graph.json` | 2,536 节点 / 3,045 边 | OSM 步行/骑行网络；mode 0=1,067、mode 1=1,978 |
| `campus/events.json` | 160 条，28 条成功落地点，60 条有时间，18 条 explicit | 冰岩开放平台热帖 + 羽球源（本次 503） |
| POI 计数 | 停车 41、充电 8、快递 11、打印 11、校门 4、入口 5 等 | `pois.yaml` + OSM POI |

稳定 ID：

- 建筑：OSM `way/<id>` / `relation/<id>`（多环带 `/0`）。**事实：** 733/733 有唯一 id。
- 地点：构建时按数组顺序赋 `id: places.length`。**事实：** 577/577 唯一；但这不是跨构建稳定 ID——新增/删除/排序变化会导致数字 id 漂移。
- POI 自定义条目：无独立永久 ID，也无 revision id；靠 name+coords 去重。
- 标注（运行时）：`randomUUID()`，稳定但只作为标注实体，不是正式地点 ID。

**“目前数据是否支持持续更新？”**

- 可以更新：开发者模式可写 `edits.yaml` / `pois.yaml` / `labels.yaml` / `annotations.yaml`，但需要重建 `campus:build`，且由开发者手动提交。
- **不能直接支撑普通用户共建**：没有提交草稿、审核、发布、版本、贡献者署名、回滚与权限模型。
- 有“运行时标注”和“导出后人工合并”路径，但它是**开发者辅助流程**，不是线上审核闭环。

### 4.3 地图标注与维护能力

【代码事实】

- `campus/annotations.yaml`：**人工维护的数据源**，用于把学院、别名、楼栋标签等合并进 OSM 建筑；这是静态仓库数据，不是用户提交。
- `campus/annotations.json`：**运行时用户标注**，由 `/api/annotations` 写；`gitignore` 忽略；需 `pnpm annotations:export` 导出为 YAML 后人工合并到 `pois.yaml`。
- `campus/edits.yaml`：**重命名/隐藏/删除/set/add/group** 的修订清单；只在开发模式服务端接口写入；构建时逐条应用。
- `campus/cuts.json`：**开发者手工裁切线**，构建时作用于边界和建筑。
- `campus/labels.yaml`：楼名层级，开发者表单可改。
- `campus/annotations.yaml` 和 `pois.yaml` 都有 `source` 字段；`pois.yaml` 中每条条目有来源，但部分来源是“公开资料/待核实”。

**现状判断（按题目 A/B/C）：**

- **A. 仅供开发者使用的地图维护工具**：`edits.yaml`、`cuts.json`、`labels.yaml`、`build-campus.ts` 的人工流程。事实：`/api/dev/*` 在生产环境 403，实际写入需要终端/构建。
- **B. 普通用户可以使用的贡献功能**：`/api/annotations` + 用户模式。**事实：** 页面可用，但无身份认证、无审核、无正式地图写入；只写匿名运行时文件。
- **C. 已经具备用户提交、审核和发布闭环**：**否。** 没有审核队列、审核角色、发布状态、拒绝原因、贡献者账本、版本或撤销；`annotations:export` 是人工离线导出，不是审核。

### 4.4 后端与数据存储

【代码事实】

- `src/core/store.ts`：`JsonStore` 读/写整份 JSON。`read()` 在解析失败时**返回 fallback**；`write()` 直接覆盖文件。没有锁、原子写、临时文件、fsync 或 per-record 事务。
- 标注 API：`POST /api/annotations` 直接追加；`PATCH /api/annotations/:id` 无作者校验；`DELETE` 无权限校验；`POST .../confirm` 任意人可无限加确认数。
- 留言 API：`POST /api/notes` 直接追加；`DELETE /api/notes?id=` 无权限校验；`author`/`authorId` 来自客户端。
- 贡献记录：`Annotation.author` 是客户端提交的 20 字字符串，`createdAt` 服务端生成；没有 userId、revision、设备或审核记录。
- 人和层身份：`src/app/api/_renhe.ts` 的 `viewerOf` 只读 `x-profile-id` 请求头；接口把它当作用户身份。**这不是认证。**
- `/api/health`：返回 `app:"dili"` 和 `root` 路径；不用于认证。

**是否支撑：普通提交、修改建议、管理员审核、审核后更新正式地图、记录贡献者、保留历史？**

| 需求 | 现状 | 结论 |
|---|---|---|
| 普通用户提交地点 | 有 `POST /api/annotations`，但只写运行时 JSON | 仅演示级 |
| 用户修改建议 | 有 `PATCH /annotations/:id`，无身份/审核 | 仅演示级，且可被任意人改 |
| 管理员审核 | **无** | 未完成 |
| 审核后更新正式地图 | 需人工导出 YAML + rebase/commit + build | 未形成线上闭环 |
| 记录贡献者 | 有 `author` 字符串 | 不可信、不可追溯 |
| 保留历史 | 运行时 JSON 只有当前状态；`edits.yaml` 有追加条目但无提交者、状态与修订链 | 未完成 |

**安全问题（事实）：**

1. **身份可伪造**：任何客户端可带任意 `x-profile-id`；人和 layer 的联系方式/申请权限不能被当作真实权限。
2. **可改正式数据**：`PATCH/DELETE /api/annotations` 无校验；任何可访问服务的人可以改/删他人标注。
3. **并发覆盖**：`JsonStore` 整份读改写无锁；两个请求并发 `POST` 可能互相覆盖。`notes` 和 `annotations` 都受影响。
4. **数据丢失风险**：坏 JSON 被 `JsonStore.read()` 静默当作空 fallback；下一次写入可能覆盖原数据。
5. **恶意重复提交**：无速率限制、无幂等键、无审核；`confirm` 可无限刷。
6. **贡献记录不可追溯**：`author`/`authorId` 来自客户端，`removeNote`/`removeAnnotation` 不记录删除者或原因。

### 4.5 路网与导航

【代码事实】

- `src/map/graph/route.ts`：`haversine`、`nearestNode` 线性扫描、二叉堆、A*；边有 `mode`（0 只能步行 / 1 骑行可走）和 `campus` 标记。
- `route()`：walk 用全部边；ride 只走 rideable 边，起终点 120 米内允许步行边；`minutes` 按 walk 1.3 m/s、ride 4 m/s。
- `campus/graph.json`：2,536 节点、3,045 边；主分量统计在构建日志和 `graph.mainRoot`。
- `/api/route`：校内边界校验；`mode` 只接受 walk/ride；找不到返回 404 `路网不连通`。
- **没有**：电动车专属速度/禁行区/停车点/落客点/建筑入口吸附；没有第二段步行路径；没有导航历史持久化。

**对电动车停车接驳的缺口（推断）：**

1. 图只有 `mode` 两档，不是“电动车禁止/允许/许可”三档或按道路类型规则表；需要新增规则字段和构建映射。
2. 停车区域只是 POI 点（`parking`），不是可导航实体与容量模型；没有入口/建筑容器关系。
3. 没有“停车区域 → 建筑入口”的第一段/第二段双路径模型；`route` 只支持单段起终点。
4. 无“用户实际导航路线”记录（本地或服务端都没有）。

**结论：** 现有骑行路网和 A* 可以直接复用为算法基础，**不能称为已完成电动车专属导航**。

### 4.6 游戏化能力

【代码事实】当前只有：

- `Profile`：名字、年级、性别、专业、introduction、tags、avatar、cover、contact、createdAt。
- `mycar.ts`：本机 localStorage 停车位置。
- `notes`：留言 + 聚合热度（按不同人计 voices，3 人以上 hot）。
- `annotations`：用户标注 + `confirmations`。
- 人和：信息卡、条目、申请、关系、联系方式闸门。
- 无经验、无等级、无徽章、无成就、无收藏、无导航历史、无贡献账本、无探索记录。

**能否支撑成长路径？** **数据结构尚未支撑。** 现有 `confirmations` 只是计数器，不是可审计贡献；`author` 不可信；没有“地点页/路线/区域”的探索事件模型；没有去重与防刷键；没有服务端验证的导航完成事件。

**防刷问题（推断）：** 仅打开地图或调用 `/api/route` 不应发奖。必须记录“有效探索事件”的验证条件（例如：起点/终点、时间、最短路径命中、设备/身份、单日上限），并服务端去重；当前完全没有这些基础。

### 4.7 像素风与 2.5D

【代码事实】

- 样式：远端 OpenFreeMap positron，`MapView` 隐藏基础 building fill，自绘 8 类建筑和标签。
- 设计令牌：`design/tokens/base.tokens.yaml` + `src/styles/tokens.ts`，颜色从令牌派生；Tailwind CSS 4、CSS 变量。
- 图标：MapLibre `circle` / `symbol` 文本，没有自定义 sprite / 图标图片；`public/` 有字体和人和封面图，无地图建筑贴图。
- 缩放：`LABEL_STEPS = [13,15,17,19]`；`LAYER` 的 `minzoom` 只在标签；建筑呈现本身无风格切换。
- 3D：无 `fill-extrusion`、无 `pitch`（`page.tsx` 只渲染 `MapView`），无建筑高度数据。
- 性能：`MapView.tsx` 3601 行；每层都是 GeoJSON source；733 建筑、2,536 图节点、140KB 活动；移动端未做设备性能测试。

**可行性判断：**

| 改造 | 可行性 | 技术路径与限制 |
|---|---|---|
| UI 像素风 | 高 | 令牌 + 字体 + 像素图标 + 按钮/面板 CSS；不必改地图引擎。需要原创素材，不能用星露谷素材 |
| 地点/分类图标像素化 | 高 | 用 MapLibre `symbol` + sprite / `icon-image`，或 HTML marker；分类较多需 sprite atlas |
| 高倍率像素重点建筑 | 中 | 可给重点建筑做 `symbol` 图标或图片图层；早先**不是**整片建筑替换，避免遮挡真实轮廓与可点性 |
| 2.5D 重点建筑 | 中 | MapLibre 5 支持 `fill-extrusion` 但有真实成本：需要高度/楼层数据、pitch、阴影；当前建筑无高度字段。也可用 `symbol` 锚点 + 原创等距 PNG/Sprite，不要求引擎更换 |
| 按 zoom 切换视觉 | 高 | `zoom`/`minzoom` 分层 + 样式/图层 visibility；已有多档标签基础 |
| 不影响交互叠加 | 中高 | 现有 `queryRenderedFeatures` 依赖图层 id；新增装饰层需确保事件穿透/点击优先级 |

**明确建议：** 不更换 MapLibre。先做 CSS/令牌/图标与 zoom 分层；2.5D 作为单独少量重点建筑实验，不以全校园 3D 为前提；必须建立原创像素素材清单与授权记录。

---

## 5. 代码复用清单

等级：**A 直接复用 / B 适配复用 / C 需要重构 / D 不再使用**。

| 模块 | 当前所在位置 | 当前状态 | 复用等级 | 主要问题 |
|---|---|---|---|---|
| 地图初始化 | `src/components/MapView.tsx:301-318` | 已运行，有边界/maxBounds | **A** | 3601 行单体；后续需抽离但不必重写初始化 |
| 地点搜索 | `src/map/places/search.ts` + `/api/places/route.ts` | 已运行，名字/别名/距离/削词 | **B** | 仅子串匹配、无拼音/纠错/分页；正式地点 ID 会变 |
| 分类图层 | `src/map/category.ts` + `registry.ts` | 已运行，8 建筑/9 POI | **B** | 分类硬编码在代码；需可配置/审核后的分类来源 |
| 地图数据 | `campus/buildings.json`、`places.json`、`graph.json` | 733 建筑、577 地点、2536 节点 | **B** | 构建产物，地点数字 id 不稳定；需来源/版本字段扩展 |
| 地点标注 | `src/map/annotate/*` + `/api/annotations` | 运行时匿名点，有 confirm | **C** | 无认证/审核/历史/去重；不能直接作为共建 |
| 路网寻路 | `src/map/graph/route.ts` + `/api/route` | walk/ride，A* | **B** | 需扩展通行规则、停车接驳、入口；算法可保留 |
| 数据存储 | `src/core/store.ts` | 整份 JSON 读改写，坏数据 fallback | **C** | 无锁/无原子/无 schema migration；不能支撑多人写入 |
| 用户身份 | `src/app/api/_renhe.ts` + `MapView` 的 localStorage | 演示 `x-profile-id` | **C** | 可伪造；不能用于贡献归属/审核/权限 |
| 匹配系统 | `src/matching/*`、`src/app/match/*` | 主干为早期 Match；V0.2 三策略不在主干 | **D（对 HUSTmap）** | 与地图共建无直接关系；不删除，不纳入 V1.0 核心 |
| 前端设计 | `design/tokens/*`、`src/styles/*`、`src/components/MapView.tsx` | 令牌化颜色，Tailwind 4，MapLibre | **B** | `MapView` 需拆组件；像素风需新增原创资产与 sprite 流程 |
| 开发者模式 | `MapView.tsx` 开发者块 + `/api/dev/edit` | 仅开发环境，写 YAML + 重构建 | **B（仅流程借鉴）** | 不是普通用户审核工具；不能直接暴露生产接口 |
| 校园地图数据构建 | `scripts/build-campus.ts` | OSM + YAML + edits → JSON | **B** | 单体脚本、全量重建、无增量/事务；可保留算法与格式 |
| 我的车 | `src/map/personal/mycar.ts` | localStorage WGS-84 点 | **A** | 与电动车 P1 有关，可作为“停车位置”交互参考；不是公共服务 |
| 活动/留言 | `src/map/events/*`、`src/map/notes/*`、`/api/events`、`/api/notes` | 活动只读；留言无审核/无权限 | **B / C** | 留言存储与标注同类问题；活动来源外部 503 |
| 坐标转换 | `src/map/locate/geo.ts` | GCJ-02 ↔ WGS-84 | **A** | 有单测；直接复用 |
| 楼名层级/优先级 | `src/map/labels.ts` | 13/15/17/19 四档 + priority | **A / B** | 适合像素风分层基础；依赖构建期属性 |

---

## 6. 新版本技术可行性

### 6.1 地图共建

- **可直接复用：** 地图渲染、搜索、图层、坐标、POI 数据。
- **必须新建：** 地点提交实体（草稿→审核→发布）、正式 POI 表（带稳定 ID/来源/版本）、审核角色、贡献账本。
- **建议：** 用数据库（至少 SQLite）替代当前运行时 JSON；保留 `campus/*.yaml` 作为 bootstrap/导入源，而不是最终真相源。
- **风险：** 现有 `edits.yaml` 是开发者“重命名/隐藏”的补丁列表，不是可审核的变更集；不能直接作为用户贡献存储。

### 6.2 地点审核

- **现状：** 无任何审核模型。
- **可行路径（仅建议，不实现）：**
  - `submission`（用户提交、类型、坐标、名称、证据、作者）
  - `submission_revision`（字段变更、审核意见）
  - `moderation_action`（通过/拒绝/合并/回滚）
  - 发布事务写正式 `place` 并记录 `revision`/`contributor`。
- **必须有：** 身份认证、服务端权限、内容校验、重复/恶意检测。

### 6.3 数据动态更新

- **当前：** 所有正式地图数据是构建产物；用户标注只在 `campus/annotations.json`，需重新构建才能进入地图。
- **可行性：** 高，但需要重构“数据读取”和“发布”边界：线上 API 应读正式库/快照，不直接读 `campus/*.json`；构建器继续用于首次导入与离线校验。
- **风险：** 当前 `readCampusJson` 在生产环境缓存构建产物；若不改，审核通过的 POI 需要重启/重建才能生效。

### 6.4 贡献者系统

- **当前：** `Annotation.author` 是客户端字符串；`Profile` 存在但没有贡献记录。
- **可行性：** 可行，但必须先把身份和审核做实。
- **建议：** 只把“审核通过”的变更写入贡献账本；不要把提交、点开、确认按钮本身当作贡献。

### 6.5 游戏化成长

- **当前：** 无经验/等级/徽章/探索记录；只有 `confirmations` 计数字段。
- **可行性：** 技术上可行，但应先做事件模型与防刷，再做奖励。
- **未知：** 用户是否喜欢成长机制、奖励是否能促进高质量贡献，没有产品验证。

### 6.6 像素风地图

- **可行性：** 高，基于现有样式/令牌/图层；不需要换引擎。
- **需要：** 原创图标 sprite、字体与颜色令牌、分类映射、移动端性能预算、素材授权记录。
- **风险：** 像素图标在低分辨率/高 DPI/密集 POI 下拥挤；分类越多，像素图标越难区分。

### 6.7 高倍率 2.5D 建筑

- **可行性：** 技术上中高；产品上中等。
- **路径：** 少量重点建筑用 `fill-extrusion`（需高度）或 2.5D sprite（无需高度）；按 zoom 阈值启用，保证点击语义不丢。
- **风险：** 无建筑高度/楼层数据；3D 会遮挡标签与交互；移动端 GPU 性能未测。

### 6.8 电动车停车接驳

- **现状：** `ride` 路网和 POI `parking` 只能算基础设施参考；没有停车区域实体、通行规则、入口、第二段步行。
- **可行性：** 算法可扩展；数据与产品规则是主要缺口。
- **必须决定：** 谁提供“电动车可走/禁行”与“停车区容量/入口”的权威数据；停车区是否作为导航终点；接驳路径如何验收。

---

## 7. 技术风险

### 7.1 数据

- 地点 `id` 是数组下标生成，不是稳定永久 ID；新增/删除/重建会导致引用漂移。
- POI 条目没有独立永久 ID；名称+坐标去重对“同名不同点”不够。
- `source` 不是强校验字段；部分来源是“待核实”，不能一视同仁。
- 构建数据中有 733 建筑但只有 382 有名；经历与例外需要人工策略。

### 7.2 身份与权限

- `x-profile-id` 可伪造；所有人和权限判断建立在此。
- `/api/annotations` 的 PATCH/DELETE 和 `/api/notes` 的 DELETE 无身份/作者校验；【运行事实】匿名 `POST /api/annotations` 返回 201，随后 DELETE 返回 200。
- 生产 `/api/dev/*` 已 403（【运行事实】），但开发环境仍可写正式数据；开发端口/目录混淆是历史已知坑（`docs/TODO.md`）。

### 7.3 并发

- `JsonStore` 无锁、无原子写；并发 POST 可能丢失更新。
- 当前地图标注/留言是单机本地文件假设，不能满足多用户；即使单机，请求并发也能覆盖。
- 人和 V0.2 有更强的锁设计，但它不在主干地图代码中，不能把其结论当作地图存储已解决。

### 7.4 地图渲染

- 依赖远端底图/字体；断网白屏是已知问题（`docs/TODO.md`、`docs/STATUS.md`）。
- `MapView.tsx` 3601 行单体，修改地图交互/样式风险高。
- 图层加在遮罩上方，新增图层若顺序/事件处理不当会被遮挡或误点。
- 当前没有 sprite/像素资产流程，新增图标会增加 bundle/加载复杂度。

### 7.5 性能

- 733 建筑、2,536 节点、577 地点、160 活动在同一客户端加载；目前 307 kB First Load JS（构建输出）。
- 未做真机 CPU/GPU/内存测试；像素 sprite、2.5D、更多 POI 会叠加压力。
- 全量 `campus:build` 是同步重建；未来审核发布如果每次重建会阻塞/慢。

### 7.6 用户行为数据可信度

- 标注 `author`、留言 `author/authorId` 均客户端提交；无法防止冒充。
- `confirmations` 可被同一客户端无限增加；不能当独立第三人验证。
- `/api/route` 没有完成/实际到达事件；不能把调用 API 当作探索。
- 游戏化必须建立在服务端验证、去重和审核后的贡献上，否则会被刷分/虚假贡献污染。

---

## 8. 测试与工程质量审计

### 8.1 实际执行

| 命令 | 环境 | 结果 |
|---|---|---|
| `corepack pnpm typecheck` | Windows，Node 24.23.0，mapnew Worktree | **退出 0**，无输出错误 |
| `corepack pnpm test` | 同上，复用主工作区依赖 | **155 tests / 155 pass / 0 fail / 0 skip**，退出 0 |
| `corepack pnpm build` | 同上，`NEXT_TELEMETRY_DISABLED=1` | **退出 0**，21 条路由生成；构建成功 |
| `GET /api/health`（3200 预览） | 同上 | 200，`app:dili`，root 指向 mapnew |
| `POST /api/annotations` + `DELETE /api/annotations/:id` | 同上，生产预览 | 201 / 200，删除成功；测试后 `campus/annotations.json` 为 `[]`（2 B） |
| `GET /api/dev/edit` | 生产预览 | **403**，符合开发接口关闭设计 |
| `git diff --check` | mapnew | 退出 0，无空白错误 |

### 8.2 已知警告

- 构建警告：`./src/matching/semantic/server.ts Critical dependency: the request of a dependency is an expression`。这是人和模块的可选本地语义通道；**未安装 BGE 模型、未验证真实模型推理**。
- `corepack pnpm` 在 PowerShell 中输出安装摘要；这是 Corepack 首次接管，不是应用失败。
- 测试输出中部分测试是人和/匹配历史实现；本轮 155 项不等于 HUSTmap 共建、2.5D、像素风或电动车功能已被测试。

### 8.3 CI

- 仓库只有 `.github/workflows/pheromone-check.yml`；没有 `pnpm test` / `build` / `typecheck` 的 GitHub Actions 工作流。地图质量目前依赖本地测试和人工检查。

### 8.4 未覆盖

- 真实浏览器端到端（本轮仅 HTTP 与构建；未用浏览器逐步验证地图交互、移动端触摸、离线、像素风）。
- 并发写入、数据损坏恢复、权限绕过、恶意提交、审核工作流。
- 真实设备性能、2.5D/像素 sprite、真机定位权限。
- 真实用户研究、贡献质量、地图数据更新闭环。

---

## 9. 推荐的新版本架构（仅建议，不实现）

```mermaid
flowchart LR
    UI["HUSTmap Web UI<br/>地图/搜索/详情/贡献/成长"] --> API["应用 API<br/>read + submission + moderation"]
    API --> AUTH["可信身份与会话"]
    API --> MOD["审核与发布服务"]
    API --> READS["地图读取服务<br/>正式快照/缓存"]
    MOD --> DB[("关系数据库<br/>place / submission / revision / contribution")]
    READS --> DB
    MOD --> GEO["几何/去重/分类校验"]
    GEO --> DB
    
    BOOT["OSM/YAML 现有数据<br/>导入/校验"] --> DB
    DB --> TILES["可选矢量瓦片/GeoJSON 缓存"]
    TILES --> UI
    API --> ROUTE["导航服务<br/>步行/骑行/电动车规则"]
    ROUTE --> UI
    UI --> GAME["成长事件<br/>服务端验证 + 去重"]
    GAME --> DB
```

模块建议：

1. **地图展示层**：保留 MapLibre；拆分 `MapView` 为地图、图层、搜索、卡片、模式工具等组件；保留 `registry` 作为图层声明。
2. **数据读取层**：正式校园数据从数据库/快照 API 读取；`campus/*.json` 只作为导入产物或离线兜底。
3. **贡献与审核层**：提交、修订、审核动作、发布事务、贡献账本分离；不要复用 `JsonStore` 做多人写。
4. **身份层**：真实会话与角色（学生/审核员/管理员），所有写操作服务端授权；不再使用 `x-profile-id` 明文头。
5. **导航层**：保留 A* 和 `graph.json` 构建；扩展通行模式/停车区/入口与接驳路径。
6. **游戏化层**：基于审核后的贡献与验证过的探索事件；先做不可刷的记账，再做等级/徽章。
7. **视觉层**：令牌 + Tailwind + MapLibre sprite；像素/2.5D 作为独立素材与图层，不改变底图引擎。
8. **匹配模块**：不纳入 HUSTmap V1.0；保留现有代码避免破坏，但在产品导航/路由中与地图解耦。

---

## 10. 待产品确认事项

必须由产品负责人决定：

1. **身份**：HUSTmap 是否接入学校统一认证？没有统一认证时，贡献积分是否仍可见/可兑换？
2. **贡献真相源**：正式地图以数据库还是 Git/YAML 为真相源？开发者模式是否只用于 bootstrap/批量校正？
3. **审核模型**：普通学生提交后是否需要审核？谁审核？是否允许“多人确认自动通过”？确认者是否必须实名/去重？
4. **数据历史与回滚**：保留多少历史？用户删除后是否保留审计记录？贡献者能否撤回？
5. **贡献留名**：公开显示真名、昵称、匿名还是贡献等级？联系方式是否任何情况下都不进公开地图？
6. **游戏化边界**：积分由什么事件产生？审核通过算贡献，提交未通过是否给分？探索奖励如何验证真实到达？
7. **电动车规则**：停车区、禁行/通行规则由谁提供？是否展示“建议/非官方”？停车点到入口的接驳是否进入导航路线？
8. **充电桩数据**：是否与外部接口合作？实时空位/设备状态的可靠来源与 SLO？不能获取时如何展示“未知”？
9. **视觉效果**：像素风的原创素材预算与授权记录；2.5D 是少量重点建筑还是全校园？移动端最低性能目标？
10. **地图开放范围**：只校内？校外边界如何处理？是否允许用户新增校外地点？
11. **Match 模块去留**：是否从 HUSTmap 导航移除，还是仅隐藏入口？不能未经授权删除。
12. **审核与贡献的隐私**：保存哪些用户行为数据？保留期限？是否需要匿名化？

---

## 11. 开发前置条件

### 必须先解决（开始社区共建前）

1. **可信身份与会话**：不再用客户端 `x-profile-id` 判定贡献者/审核者/作者。
2. **正式数据模型与存储**：稳定地点 ID、提交/修订/审核/发布/贡献账本；至少使用支持事务与唯一约束的数据库。
3. **写接口权限与校验**：现有 `PATCH/DELETE annotations`、`DELETE notes` 的无权限行为必须关闭或改造。
4. **审核/发布闭环**：未审核数据不得直接进入正式地图；审核通过才可写正式表并触发读取缓存更新。
5. **数据备份与回滚**：从现有 JSON/YAML 导入时保留来源、版本、备份，不能覆盖原数据。

### 可以在开发过程中逐步解决

1. `MapView.tsx` 拆分与组件化。
2. 分类/图层配置化、搜索增强（拼音/纠错/分页）。
3. 地点 id 迁移与兼容读取。
4. 像素风/2.5D 素材与 zoom 分层。
5. 导航通行规则、停车区/入口、接驳路径。
6. 游戏化奖励规则与界面。
7. CI 增加 `typecheck/test/build`。

### 现在就能直接开始（低风险）

- 以 `mapnew` 为分支，先做**只读产品骨架**：地图展示层重构、搜索、地点详情、图层和设计令牌。
- 保留 `scripts/build-campus.ts` 数据构建，作为导入/校验工具，不在第一阶段替换。
- 先做 UI/设计令牌与像素风资产试验，不碰正式写入路径。

---

## 12. 最终答复：哪些能沿用、哪些必须调整、哪些要重新设计

### 可以直接沿用

- MapLibre 地图初始化与边界/遮罩（`MapView.tsx:301-318`、`campus/boundary.json`）。
- 建筑、POI、道路、分类图层的渲染与筛选（`src/map/layers/*`、`src/map/category.ts`）。
- 地点搜索的名字/别名/距离/削词（`src/map/places/search.ts`），但需增强。
- 坐标转换（`src/map/locate/geo.ts`）。
- A* 路网、最近节点吸附、步行/骑行基础（`src/map/graph/route.ts`）。
- 楼名四档与优先级（`src/map/labels.ts`）。
- 设计令牌与 Tailwind 基础（`design/tokens/*`、`src/styles/*`）。
- 现有 `campus/*.yaml` 作为初始数据导入源（不是最终真相源）。

### 必须调整

- **身份**：`x-profile-id` → 可信会话；贡献/留言/审核全部绑定服务端身份。
- **存储**：`JsonStore` → 事务数据库；地图投稿/留言不再整份 JSON 覆盖。
- **数据读取**：`readCampusJson` 从构建产物 → 可更新的正式数据源/快照。
- **地点 ID**：数组下标 → 永久稳定 ID + 兼容映射。
- **导航**：`walk/ride` → 电动车通行规则、停车区、入口与接驳段。
- **MapView**：3601 行单体 → 可维护的组件与状态边界。
- **标注 API**：匿名 CRUD → 提交/审核/权限/去重/历史。
- **游戏化**：`confirmations` 计数 → 审核后的贡献账本 + 验证过的探索事件。

### 需要重新设计

- **社区共建领域模型**：Submission / Revision / Review / Publication / Contributor。
- **审核后台与发布事务**：谁能批、如何拒绝、如何合并重复地点、如何回滚。
- **地图数据版本与冲突处理**：稳定 ID、合并策略、离线/在线快照。
- **游戏化诚信模型**：防刷、重复提交、无效导航、匿名/实名贡献。
- **像素风/2.5D 素材流水线**：原创 sprite/等距资产、授权记录、缩放层级、性能预算。
- **电动车停车接驳产品规则**：停车区与建筑入口关系、通行规则来源、导航验收标准。

**下一步不应直接开发新功能。** 建议产品负责人先对第 10 节的身份、数据真相源、审核模型、游戏化与视觉资产预算作出决定，再开始 HUSTmap V1.0 的实现；本审计到此停止。

---

## 13. 审计操作记录（可复核）

- `git status --short --branch`：主工作区干净；V0.2 独立 Worktree 分支存在。
- `git branch -avv` / `git log --oneline --decorate -20` / `git worktree list` / `git remote -v`：见第 2 节。
- `git merge-base --is-ancestor` / `rev-list --left-right --count`：确认历史分支均已合入 `origin/main`。
- `git worktree add -b mapnew <path> origin/main`：创建 `mapnew`，HEAD `80aaadb`。
- `corepack pnpm typecheck`：退出 0。
- `corepack pnpm test`：155/155 通过。
- `corepack pnpm build`：退出 0；21 路由；仅语义动态依赖警告。
- `next start --port 3200`：`/api/health` 200；`/api/boundary` 200；`/api/places?q=东九` 200；`/api/annotations` 200；`/api/notes` 200。
- `POST /api/annotations` 201 + `DELETE` 200：验证匿名写/删行为；删除后运行时文件为 `[]`，未提交。
- `GET /api/dev/edit` 403：生产开发者接口关闭。
- `git diff --check`：退出 0。
- 未执行 `campus:build`、`seed`、`events:sync` 等会改写数据的命令；未运行 `pnpm install` 升级依赖；未提交/推送。
