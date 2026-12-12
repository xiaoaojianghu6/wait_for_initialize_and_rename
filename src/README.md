# src/ — 实现说明

## 目录划分

```
src/
  app/                    Next.js App Router
    game/                 游戏路由（页面、样式、布局）
    api/game/             游戏接口（REST，统一 {ok, data} 信封）
    layout.tsx            根布局（metadata、viewport）
    globals.css           全局样式
  game/
    domain/               纯规则层：到访、故事、点赞、委托、成就、天气、头像、手账、定位核验
    server/               数据层与外部接口
      db.ts               node:sqlite 连接与迁移
      repos/              仓储（places、players、stories、visits、squads、quests…）
      services/           业务服务（game-service、route-service）
      bingyan/            冰岩适配器与聚合服务
      weather.ts          天气接口封装
    client/               React 组件与客户端逻辑
      GameApp.tsx         游戏主组件
      map/                地图组件与相机（GameMap、useCamera）
      panels.tsx          情报面板、手账面板
      icons.tsx           图标组件
      api.ts              API 客户端
  map/                    旧版地图工具（保留在 / 路由）
    graph/route.ts        路网图算法（Dijkstra 步行路径）
    category.ts           地点分类与配色
  matching/               旧版人和匹配引擎（保留）
  bingyan/                冰岩 API 客户端（带缓存、超时、错误处理）
  components/             旧版组件
  styles/                 设计令牌
```

## 架构分层

```
domain/   ← 纯 TypeScript 函数，无 IO，可单测（node:test）
server/   ← node:sqlite 仓储 + 冰岩适配 + 天气接口
client/   ← React 组件 + fetch 客户端
```

- **domain/**：所有游戏规则（到访去重、点赞重算占领者、委托状态机、天气章映射、小队路线选择、定位的现场核验）都是纯函数，不依赖数据库或浏览器。
- **server/**：数据持久化用 Node 内置 `node:sqlite`（无原生编译依赖）；冰岩与天气接口有独立的适配层，失败时降级并如实返回原因。
- **client/**：地图自绘（Canvas 相机 + SVG 图层 + PNG 批次图），不依赖 MapLibre；UI 组件复用队友原型的像素视觉体系；`useGeolocation` 封装浏览器定位，`RouteWalker` 让松鼠吉祥物沿路线行走。

## 安装与运行

```bash
pnpm install          # 安装依赖
pnpm db:reset         # 建库 + 迁移 + 灌入种子数据
pnpm dev --port 3100  # 开发模式
pnpm preview          # 生产模式（先 build 再 start）
```

环境要求：Node.js 22.5+（`node:sqlite`），pnpm 9/10。本项目在 Node 24 上验证。

## 构建与测试

```bash
pnpm typecheck        # TypeScript 类型检查
pnpm test             # node:test 单元测试（249 项）
pnpm build            # Next.js 生产构建
pnpm game:map         # 重新生成地图（campus/ 数据变更后执行）
```

## 地图生成管线

```
campus/buildings.json   733 栋楼（真实轮廓）
campus/graph.json       3045 段路（真实路网）
campus/osm.xml.gz       湖 / 林地 / 公园 / 球场
campus/places.json      原始地点 + 地标锚点
        ↓
scripts/game/build-map.mjs
        ↓
public/game/assets/map/terrain.png       地形（草地、水体、林地、道路、边界雾）
public/game/assets/map/bd-b0..3.png      楼栋四批次位图
public/game/assets/map/veg-back/front.png 植被楼前楼后两层
public/game/assets/map/buildings.svg     瘦矢量层（标签、地标、点击热区）
public/game/data/places.json             地点数据
public/game/data/map-meta.json           投影参数
```

## 与 PRD 和设计令牌的关系

- 产品需求以 `product/README.md` 为准。
- 视觉令牌以 `design/tokens/` 与队友原型的 CSS 为准。
- 接口契约统一 `{ ok: true, data }` / `{ ok: false, error: { code, message } }`，入参用 zod 校验。

## 接口清单

| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/api/game/bootstrap` | 地点、今日委托、玩家状态、小队、同行推荐、故事摘要 |
| GET/POST | `/api/game/session` | 获取当前玩家 / 创建新玩家 |
| PATCH | `/api/game/me` | 更新昵称、头像参数、小队 |
| POST | `/api/game/visit` | 记录到访（同日同地去重；可带设备定位，服务端核验是否在现场） |
| POST | `/api/game/stories` | 发布故事（先到访） |
| POST | `/api/game/stories/[id]/like` | 点赞/取消，重算占领者 |
| POST | `/api/game/quests/[id]/accept` | 接取委托 |
| POST | `/api/game/quests/[id]/answer` | 猜谜回答 |
| POST | `/api/game/quests/[id]/claim` | 领取纪念章 |
| GET | `/api/game/places/[id]` | 地点详情 |
| POST | `/api/game/places` | 开发者：命名未命名楼 |
| PATCH | `/api/game/places/[id]` | 开发者：改名/改简介 |
| DELETE | `/api/game/places/[id]` | 开发者：删除地点 |
| POST | `/api/game/squads` | 创建小队 |
| GET | `/api/game/weather` | 实时天气（open-meteo） |
| GET | `/api/game/route?from=&to=` | 步行路线规划（也可用 `to=&fromLng=&fromLat=` 从设备位置出发） |
| GET | `/api/game/bingyan` | 冰岩数据（账号、课表、球局、热点） |
