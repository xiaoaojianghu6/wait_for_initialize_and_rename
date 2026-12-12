# HUSTory · 把校园走成你的故事

![横幅：像素校园、吉祥物与四枚分类图标](docs/screenshots/banner.png)

> **HUSTory** = HUST + history：把整个华科校园变成一张可以走进去的像素地图。
> 一个长在真实校园数据上的像素地图游戏：走委托、盖印章、留下故事、遇见同路的人。
> 地图不是画的，是用 733 栋楼、3045 段路、真实的湖和林地生成出来的；楼有名有姓，路能走出真实分钟数。
> Make campus your HUSTory.

游戏入口：`/game`（开发时 `http://localhost:3100/game`）。
旧版校园地图工具仍然保留在 `/`，说明见文末「旧版工具」。

## 这是什么

HUSToday 解决了「查」的问题（课表、场馆、通知），HUSTory 要解决「走」的问题：校园里值得去的地方散落在各处，
去过什么、和谁同路、这周该往哪走，都没有一个地方承接——一个管「今天要查什么」，一个管「今天走过了什么」。

我们把校园当成一张可以探索的地图：**地点**是真实的楼、湖、广场、校门；**到访**靠人真的走到那里；
**印章**是每个地点的像素纪念章；**故事**留给下一个来这里的人，点赞最高的成为占领者；
**委托**给一条当天的路线；**同路人**按「去过同一个地方」推荐；**冰岩**提供课表、球局和校园热点。

![打开游戏先看到整张校园：真实路网、湖、林地与成片的梧桐](docs/screenshots/shot-world.webp)

## 地图：先长树，再长楼

地图是生成出来的，不是画的：`scripts/game/build-map.mjs` 读 `campus/` 的离线 OSM 快照与楼栋数据，
程序化绘制地形与楼栋。开场先看到一片郁郁葱葱的校园；随着放大，楼栋按
「学院与教学楼 → 宿舍 → 食堂与运动 → 其余」的顺序**分批从树里长出来**，缩回时按相反顺序收回去。
放大到对应层级才显示楼名；宿舍楼不逐栋显示，只显示园区名（韵苑、紫菘、喻园……）。

![放大后楼栋分批长出，楼名按层级出现](docs/screenshots/shot-zone.webp)

再放大一层，会看到楼栋的细节：挤出的 2.5D 墙体、三面受光、屋檐、瓦纹、窗格、阳台、门和屋顶水箱；
树、长椅、自行车、路灯这些透明精灵也在街区级出现。楼与树按纵深互相遮挡——树能挡楼，楼也能挡树。

![街区级：楼栋细节、分类图标与地标](docs/screenshots/shot-block.webp)

地标（南大门、毛主席像、爱因斯坦胸像、四年顶个球、纪念碑、醉晚亭）用同一套矢量画法画在图层里，
随放大从草地上弹出落位，和楼栋风格一致。

## 玩法：走到、写下、占领

点任意楼名打开地点卡。「**我到了**」记录到访——同一天同一地点只算一次；到访后才能写故事。
故事卡可以带一张真实校园照片（种子故事的照片来自 Wikimedia Commons，CC BY-SA，见
`public/game/assets/stories/CREDITS.md`）。**点赞最高的故事作者就是这个地点当前的占领者**，
超过对方时会提示「再获 N 赞即可占领」。

![地点卡：pics 插画、占领者横幅、故事与点赞](docs/screenshots/shot-card.webp)

每天有一条**今日委托**（三站路线，按顺序盖印，集齐领纪念章）；下雨天到访还能盖到
「听雨章」这样的天气限定章（下雪「踏雪章」、起雾「雾行章」、打雷「雷雨章」）。

底部「足迹」是像素手账：纪念章墙、到访/故事/占领/称号统计、成就图鉴、像素头像三参数
（样子/肤色/手里，可去照相亭拍照）。「我的」里可以加入小队、一键改用 HUSToday 昵称、
查看「可能同路的人」；每个小队每天同一条三点越野路线，能看到队友今天到过哪几站。

![像素手账：纪念章墙与成就图鉴](docs/screenshots/shot-journal.webp)

## 冰岩：真实数据进来

顶部三张卡来自冰岩开放平台：**今天几节课、几场球、几条新鲜事**（有数据才出现，没有就藏起来）。
地点卡会显示「今天在这里上课」和「几点有球局」；点「顺路去看看」，地图直接飞过去，
「带我去」用真实路网算出步行米数与分钟数。课表需要在 Hustoday App 开启云同步；
球局接口偶尔 503，卡片会原样显示冰岩的说明，不造数据。

顶栏还有校园**实时天气**与对应图标（open-meteo）；拿不到就隐藏。

## 手机上也能玩

手机（≤720px）不渲染故事气泡、楼栋批次图按需加载，触屏拖动与双指捏合都稳定 60fps：

![手机端：地图、地点卡与底部导航](docs/screenshots/shot-mobile.webp)

## 快速开始

环境：Node 22+（本项目在 Node 24 上开发）、pnpm。

```bash
pnpm i
pnpm db:reset        # 建库、迁移、灌入地点/故事/信件种子
pnpm dev --port 3100        # 开发模式：改代码即时生效，但首次编译会白一下
pnpm preview                # 演示模式：先 build 再以生产模式跑在 3100，首屏不闪
```

打开 <http://localhost:3100/game>。局域网演示：`pnpm start --port 3100 -H 0.0.0.0`，
手机连同一 WiFi 访问 `http://<电脑IP>:3100/game`。

想要随机换一张底图（改了 `campus/` 数据之后）：

```bash
pnpm game:map        # 重新生成 terrain.png / bd-b*.png / buildings.svg / places.json
```

### 冰岩 key（可选）

```bash
cp .env.example .env.local   # 若没有 .env.example，直接新建 .env.local
# 写入 BINGYAN_API_KEY=...
```

没有 key 也能完整玩，只是顶部三张卡会显示「还没配冰岩 key」。
key 与冰岩账号一一对应：一个人一个 key，演示时想切换身份就换 key 重启。
课表需要先在 Hustoday App 的「设置 → 课表云同步」上传本学期课表；球局接口偶尔 503，卡片会原样显示冰岩的说明。

### 开发者模式

顶栏「开发」开关（或 URL 加 `?dev=1`）：给未命名楼命名、改地名、删错地点（委托占用的地点拒绝删除）；
开发者视角下未命名楼显示为淡金色虚线框。改名直接写进数据库并同步地图标签。

## 地图是怎么来的

```
campus/buildings.json  733 栋楼（真实轮廓）   ┐
campus/graph.json      3045 段路（真实路网）   ├→ scripts/game/build-map.mjs → public/game/assets/map/terrain.png
campus/osm.xml.gz      湖 / 林地 / 公园 / 球场  ┘                              public/game/assets/map/bd-b0..3.png
campus/places.json     原始地点 + 地标/手工锚点                                    public/game/assets/map/veg-back/front.png
                                                                                public/game/assets/map/buildings.svg
                                                                                public/game/data/places.json
                                                                                public/game/data/map-meta.json
```

- 投影：等距圆柱，1 像素 = 2.5 米，画布外扩 760 米留给边界外的未探索区。
- 地形（`terrain.png`）：草地、公园、林地、山体明暗、球场、水体、一千多棵树（梧桐为主、含秋色梧桐，另有香樟、银杏、松、杉与灌木花草草丛）、分级道路、边界外云雾，全部用真实多边形和线程序化绘制——**AI 不画地形**。
- 楼栋（`bd-b0..3.png` + `buildings.svg`）：按真实轮廓挤出 2.5D 墙体，四个批次按放大层级分批长出、缩回时收回，批次图按需加载，矢量层只留标签、地标与点击热区，保证缩放 60fps。
- 植被（`veg-back/front.png`）：树、灌木、花草按 y 排序拆成楼前楼后两层位图，能被楼挡住，也能挡住楼。
- 地标：同一套矢量画法的小件（`markSvg`），跟着楼栋图层一起出现。
- `public/game/data/map-meta.json` 里带 `origin / kx / ky`，前端用同一套投影把经纬度换成画布坐标。

AI 只做两件事：地标参考图的风格探索，以及一批透明精灵（树、长椅、单车、路灯、地点卡插画）。地形和楼栋必须对得上真实数据，不能靠画。

## 代码结构

```
src/game/
  domain/      纯规则：到访、故事、点赞重算占领者、委托状态机、成就、头像、手账统计（可单测）
  server/      node:sqlite 仓储 + 服务 + 冰岩适配（db / repos / services / bingyan）
  client/      React 组件：GameApp、GameMap、相机、地点卡、面板、API 客户端
src/app/
  game/        游戏路由（页面、样式）
  api/game/    接口：bootstrap / session / me / visit / stories / like / quests / places / route / bingyan
scripts/
  game/        底图生成器（osm 解析、光栅器、build-map）
  db/          迁移、重置、种子
```

- 数据层用 Node 内置 `node:sqlite`，没有原生编译步骤。
- 接口统一 `{ ok: true, data }` / `{ ok: false, error: { code, message } }`，用 zod 校验入参。
- 规则都在 `domain/`，`node:test` 直接测，不依赖浏览器。

## 接口

| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/api/game/bootstrap` | 地点、今日委托、我的状态、小队、同行推荐、最新故事 |
| GET/POST | `/api/game/session` | 取当前玩家 / 用昵称开一个新玩家 |
| PATCH | `/api/game/me` | 改昵称、头像三参数、加入/退出小队 |
| POST | `/api/game/visit` | 记录到访（同一天同一地点只算一次） |
| POST | `/api/game/stories` | 留下故事（先到访） |
| POST | `/api/game/stories/[id]/like` | 点赞 / 取消，并重算占领者 |
| POST | `/api/game/quests/[id]/accept` | 接委托 |
| POST | `/api/game/quests/[id]/answer` | 猜谜类委托回答 |
| POST | `/api/game/quests/[id]/claim` | 领纪念章 |
| GET | `/api/game/places/[id]` | 单个地点详情 |
| POST | `/api/game/places` | 开发者模式：给未命名楼命名 |
| PATCH | `/api/game/places/[id]` | 开发者模式：改名 / 改简介 |
| DELETE | `/api/game/places/[id]` | 开发者模式：删除地点（委托占用的地点拒绝） |
| POST | `/api/game/squads` | 自建小队 |
| GET | `/api/game/weather` | 校园实时天气（open-meteo，30 分钟缓存） |
| GET | `/api/game/route?from=&to=` | 真实步行路线（复用 `src/map/graph/route.ts`） |
| GET | `/api/game/bingyan` | 冰岩账号、课表、球局、热点（带降级原因） |

## 旧版工具

原来的校园地图工具（分类上色、步行/骑行导航、自建 POI、开发者模式）还在根路由 `/`，
代码在 `src/map/`、`src/matching/`、`src/app/`，使用方式没有变：

```bash
pnpm seed    # 离线构建校园数据
pnpm demo    # 起开发服务器（默认 3000）
```

## 文档

- 玩法、数据模型、生成管线细节：[`docs/GAME.md`](docs/GAME.md)
- 当前状态、验证记录与已知限制：[`docs/STATUS.md`](docs/STATUS.md)
- 演示前待办：[`docs/TODO.md`](docs/TODO.md)
- 5 分钟演示脚本：[`docs/DEMO.md`](docs/DEMO.md)
- 本地搭建与常见问题：[`docs/SETUP.md`](docs/SETUP.md)
- 开发与协同规则：[`AGENTS.md`](AGENTS.md)、[`law/INFOSEMON.md`](law/INFOSEMON.md)

## 素材与数据来源

- 建筑与路网：校园 OSM 离线快照（`campus/osm.xml.gz`）与校内整理数据（`campus/*.json`、`*yaml`）。
- 地点与活动：人工整理 + 冰岩开放平台。
- 像素美术、印章、头像、照相亭：`feat/hust-pixel-campus-prototype` 分支资产。
- 地点卡插画、楼栋参考、**吉祥物（本仓库 favicon 与加载页形象）与九枚分类图标**（搜索结果按地点类别显示）：
  `pics` 分支生成的图像资产；风格探索全稿保留在 `pictures/PPIO-Image-Studio/`。
- 原始像素原型完整保留在 `public/prototypes/hust-pixel-campus/`（纯静态页，可直接打开），它的视觉体系是游戏客户端的基础。
- 另一条并行探索线 `mapnew`（MapLibre 底图上的像素皮肤，`src/map/explore/`、`src/components/map-explore/`，报告在 `docs/mapnew/`）与本项目独立演进。
- 种子故事的真实校园照片来自 Wikimedia Commons（CC BY-SA），清单见 `public/game/assets/stories/CREDITS.md`。
