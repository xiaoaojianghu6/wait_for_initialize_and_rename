# 校园探索 · 在真实的华科里走一条自己的路

> 一个长在真实校园数据上的像素地图游戏：走委托、盖印章、留下故事、遇见同路的人。
> 地图不是画的，是用 733 栋楼、3045 段路、真实的湖和林地生成出来的；楼有名有姓，路能走出真实分钟数。

游戏入口：`/game`（开发时 `http://localhost:3100/game`）。
旧版校园地图工具仍然保留在 `/`，说明见文末「旧版工具」。

![全图](docs/screenshots/final-world.webp)
![地点卡](docs/screenshots/final-place-card.webp)
![手账](docs/screenshots/final-journal.webp)
![手机](docs/screenshots/final-mobile.webp)

## 这是什么

HUSToday 解决了「查」的问题（课表、场馆、通知），但没有解决「走」的问题：校园里值得去的地方散落在各处，
去过什么、和谁同路、这周该往哪走，都没有一个地方承接。

我们把校园当成一张可以探索的地图：

- **地点**是真实的楼、湖、广场、校门，来自 `campus/` 的离线数据。
- **到访**靠人真的走到那里——「我到了」才会点亮，之后才能留下故事。
- **印章**是每个地点的像素纪念章，集章进「足迹」。
- **故事**留给下一个来这里的人，点赞最高的故事成为这个地点当前的占领者。
- **委托**给一条当天的路线：从南大门出发，去图书馆认路，再到中心操场收下最后一枚报到印。
- **同路人**按「去过同一个地方」和「同一个小队」推荐，不靠填问卷。
- **冰岩**提供身份（HUSToday 昵称）、课表、球局和校园热点；接口不可用时游戏照常跑，只把原因写在卡片上。

## 现在能玩什么

| 模块 | 现在的能力 |
|------|------------|
| 地图 | 真实路网 / 湖 / 林地 / 球场；开场先长树，放大后楼栋按「学院与教学楼 → 宿舍 → 食堂与运动 → 其余」分批从地里长出来，缩回时按相反顺序收回去；放大到对应层级才显示楼名，宿舍只显示园区名 |
| 地标 | 南大门、毛主席像、爱因斯坦胸像、四年顶个球、纪念碑等用矢量小件画在图层里，随放大弹出落位 |
| 细节 | 树、长椅、自行车、路灯是生成后引入的透明精灵，放大到街区级才出现 |
| 探索 | 点楼名开地点卡，「我到了」记录到访；到访后才能写故事（标题 32 字、正文 500 字） |
| 社交 | 故事列表、点赞、当前占领者、地点称号；点赞变化会重算占领者 |
| 委托 | 今日委托一条三站路线，接取后按顺序盖印，集齐领纪念章 |
| 足迹 | 纪念章墙、到访 / 故事 / 占领 / 称号四项统计、像素头像三参数（样子 / 肤色 / 手里） |
| 小队 | 冰岩小队、定向越野小队，可加入退出；「可能同路的人」带头像与共同地点 |
| 天气 | 顶栏显示校园的实时天气与对应图标（open-meteo，不存数据）；拿不到就隐藏 |
| 天气章 | 下雨到访盖「听雨章」、下雪「踏雪章」、起雾「雾行章」、打雷「雷雨章」，同一天同一天气只盖一次 |
| 小队越野 | 每个小队每天同一条三点路线，能看到队友今天到过哪几站，点「带我去」直接导航 |
| 开发者模式 | 顶栏「开发」开关：给未命名楼命名、改地名、删错地点；宿舍/小区只出群组名 |
| 冰岩 | 顶部三张卡：今天几节课、几场球、几条新鲜事；地点卡会显示「今天在这里上课」和「几点有球局」 |
| 搜索 | 左下角搜楼名或地标，点结果直接飞过去 |

## 快速开始

环境：Node 22+（本项目在 Node 24 上开发）、pnpm。

```bash
pnpm i
pnpm db:reset        # 建库、迁移、灌入地点/故事/信件种子
pnpm dev --port 3100        # 开发模式：改代码即时生效，但首次编译会白一下
pnpm preview                # 演示模式：先 build 再以生产模式跑在 3100，首屏不闪 # 起开发服务器
```

打开 <http://localhost:3100/game>。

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

## 怎么玩（一分钟）

1. 进 `/game`，先看到整张校园；滚轮或双指放大，楼一栋栋从树里长出来。
2. 点任意楼名，打开地点卡，按「我到了」。
3. 在同一张卡里「写一张」，留下你的故事；别人点赞多了，你会成为这里的占领者。
4. 左上角「今日委托」接一条路线，按提示走到三站，逐站盖印，最后领纪念章。
5. 底部「足迹」看印章墙，「我的」换头像、改昵称（可以一键用 HUSToday 昵称）、加入小队。
6. 顶部三张卡是冰岩的课表、球局和热点，点「顺路去看看」直接把地图飞过去。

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
- 楼栋（`bd-b0..3.png` + `buildings.svg`）：按真实轮廓挤出 2.5D 墙体，三面受光、屋檐、瓦纹、窗格、阳台、门、屋顶水箱；四个批次（0 学院与教学楼 / 1 宿舍 / 2 食堂运动公共 / 3 其余）按放大层级分批长出、缩回时收回，批次图按需加载，矢量层只留标签、地标与点击热区，保证缩放 60fps。
- 植被（`veg-back/front.png`）：树、灌木、花草按 y 排序拆成楼前楼后两层位图，能被楼挡住，也能挡住楼。
- 地标：同一套矢量画法的小件（`markSvg`），跟着楼栋图层一起出现。
- 地点卡插画与地标精灵：pics 分支的四栋楼（东九、图书馆、校史馆、光谷体育馆）等透明底像素插画，照相亭、印章、头像体系沿用队友原型的素材。
- `public/game/data/map-meta.json` 里带 `origin / kx / ky`，前端用同一套投影把经纬度换成画布坐标。

AI 只做两件事：地标参考图的风格探索，以及上面那批透明精灵。地形和楼栋必须对得上真实数据，不能靠画。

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

游戏版的产品说明与玩法在 [`docs/GAME.md`](docs/GAME.md)；更早的「地利 + 人和」PRD 留作历史记录，
在 [`product/README.md`](product/README.md)。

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
- 地点卡插画与楼栋参考：`pics` 分支生成的图像资产。
- 原始像素原型完整保留在 `public/prototypes/hust-pixel-campus/`（纯静态页，可直接打开），它的视觉体系是游戏客户端的基础。
- 另一条并行探索线 `mapnew`（MapLibre 底图上的像素皮肤，`src/map/explore/`、`src/components/map-explore/`，报告在 `docs/mapnew/`）与本项目独立演进。
- 种子故事的真实校园照片来自 Wikimedia Commons（CC BY-SA），清单见 `public/game/assets/stories/CREDITS.md`。
