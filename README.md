# HUSTory · 把校园走成你的故事

![HUSTory 产品发布海报](docs/screenshots/poster.webp)

> **HUSTory** = HUST + history。
> 游戏化探索，留下你的足迹，分享你的故事。
> HUSTory，属于 HUSTer 的 Story。
>
> Make campus your HUSTory.

---

## 产品概述

HUSTory 是一款面向华中科技大学在校生的校园探索游戏。我们将 733 栋真实楼栋、3045 段路网、
真实的湖泊与林地，在构建期转化为一张可以走进去的像素地图——不是手绘的，是从数据里长出来的。

**核心循环只有三步：走到、盖章、写故事。** 真实到访才能发文，获赞最多的人成为这栋楼的占领者，
挂上自己的锦旗；雨、雪、雾天到访，能盖到别的时候拿不到的限定章。你走过的地方，
最后连成属于你的 HUSTory。

HUSToday 管「今天要查什么」，HUSTory 管「今天走过了什么」。

![校园全景：真实路网、湖、林地与成片的梧桐](docs/screenshots/shot-world.webp)

---

## 地图：先长树，再长楼

地图是生成出来的，不是画的。`scripts/game/build-map.mjs` 读取 `campus/` 的离线 OSM 快照与楼栋数据，
程序化绘制地形与楼栋。开场先看到一片郁郁葱葱的校园；随着放大，楼栋按
「学院与教学楼 → 宿舍 → 食堂与运动 → 其余」的顺序分批从树里长出来，缩回时按相反顺序收回去。
放大到对应层级才显示楼名；宿舍楼不逐栋显示，只显示园区名。

![放大后楼栋分批长出，楼名按层级出现](docs/screenshots/shot-zone.webp)

再放大一层，会看到楼栋的细节：挤出的 2.5D 墙体、三面受光、屋檐、瓦纹、窗格、阳台、门和屋顶水箱；
树、长椅、自行车、路灯这些透明精灵也在街区级出现。楼与树按纵深互相遮挡——树能挡楼，楼也能挡树。

地标（南大门、毛主席像、爱因斯坦胸像、四年顶个球、纪念碑、醉晚亭）用同一套矢量画法画在图层里，
随放大从草地上弹出落位，和楼栋风格一致。

![街区级：楼栋细节、分类图标与地标](docs/screenshots/shot-block.webp)

---

## 玩法：走到、写下、占领

点任意楼名打开地点卡。「我到了」记录到访——同一天同一地点只算一次；到访后才能写故事。
故事卡可以带一张真实校园照片。**点赞最高的故事作者就是这个地点当前的占领者**，
超过对方时会提示「再获 N 赞即可占领」。

![地点卡：pics 插画、占领者横幅、故事与点赞](docs/screenshots/shot-card.webp)

每天有一条**今日委托**（三站路线，按顺序盖印，集齐领纪念章）；下雨天到访还能盖到
「听雨章」这样的天气限定章（下雪「踏雪章」、起雾「雾行章」、打雷「雷雨章」）。

地图右上角的**定位**按钮会读取设备当前的位置（需要你点一次授权）：地图上出现蓝色的位置点，
地点卡上的「距你」改按真实位置计算；「我到了」也会带上定位，只有人真的在楼旁（100 米内、
定位精度足够）才会被记为「已确认你在现场」。点「去这里」，松鼠吉祥物就沿着真实路网走给你看：
有定位时它跟着你走，快到时提醒「到啦，盖个章吧」；没有定位时（比如在电脑上）它把整条路线
预览一遍，让你先知道要怎么走。

![导航：松鼠吉祥物沿真实路网带路，蓝色圆点是设备位置](docs/screenshots/shot-navigate.webp)

底部「足迹」是像素手账：纪念章墙、到访/故事/占领/称号统计、成就图鉴、像素头像三参数
（样子/肤色/手里，可去照相亭拍照）。「我的」里可以加入小队、一键改用 HUSToday 昵称、
查看「可能同路的人」；每个小队每天同一条三点越野路线，能看到队友今天到过哪几站。

![像素手账：纪念章墙与成就图鉴](docs/screenshots/shot-journal.webp)

---

## 冰岩：真实数据进来

顶部三张卡来自冰岩开放平台：**今天几节课、几场球、几条新鲜事**（有数据才出现，没有就藏起来）。
地点卡会显示「今天在这里上课」和「几点有球局」；点「顺路去看看」，地图直接飞过去，
「带我去」用真实路网算出步行米数与分钟数。课表需要在 Hustoday App 开启云同步；
球局接口偶尔 503，卡片会原样显示冰岩的说明，不造数据。

顶栏还有校园**实时天气**与对应图标（open-meteo）；拿不到就隐藏。

---

## 手机端

手机（≤720px）不渲染故事气泡、楼栋批次图按需加载，触屏拖动与双指捏合都稳定 60fps。
在手机上打开并点「定位」，松鼠会跟着你的真实位置一路走到目的地。

![手机端：地图、地点卡与底部导航](docs/screenshots/shot-mobile.webp)

---

## 快速开始

### 环境要求

| 依赖 | 版本 | 说明 |
|------|------|------|
| Node.js | ≥ 22.5 | `node:sqlite` 需要 22.5+，本项目在 Node 24 上验证 |
| pnpm | 9 / 10 | 包管理器 |

### 本地运行

```bash
# 1. 克隆仓库
git clone https://github.com/xiaoaojianghu6/HUSTory.git
cd HUSTory

# 2. 安装依赖
pnpm install

# 3. 初始化数据库（建表 + 迁移 + 灌入种子数据）
pnpm db:reset

# 4. 启动开发服务器
pnpm dev --port 3100
```

打开浏览器访问 **http://localhost:3100/game** 即可开始探索。

### 生产模式（推荐演示用）

```bash
pnpm preview    # 先 build 再以生产模式启动在 3100 端口
```

生产模式首屏不闪白，性能更稳定。

### 局域网访问

```bash
pnpm start --port 3100 -H 0.0.0.0
```

手机连接同一 WiFi，访问 `http://<电脑IP>:3100/game`。

### 冰岩数据接入（可选）

```bash
cp .env.example .env.local
# 编辑 .env.local，填入 BINGYAN_API_KEY=你的冰岩key
```

没有 key 也能完整游玩，课表/球局/热点卡片会显示「还没配冰岩 key」。
key 与冰岩账号一一对应；课表需要先在 Hustoday App 的「设置 → 课表云同步」上传本学期课表。

### 地图重新生成

修改 `campus/` 数据后，重新生成地图资源：

```bash
pnpm game:map
```

---

## 开发者模式

顶栏「开发」开关（或 URL 加 `?dev=1`）：

- 给未命名楼命名
- 修改地点名称与简介
- 删除错误地点（委托占用的地点拒绝删除）
- 未命名楼显示为淡金色虚线框

改名直接写进数据库并同步地图标签。

---

## 技术架构

### 分层结构

```
src/game/
  domain/      纯规则层：到访、故事、点赞、委托、成就、天气、头像、手账（可单测）
  server/      node:sqlite 仓储 + 冰岩适配 + 天气接口
  client/      React 组件 + 地图相机 + API 客户端
src/app/
  game/        游戏路由（页面、样式）
  api/game/    REST 接口（统一 {ok, data} 信封，zod 校验）
scripts/
  game/        地图生成器（OSM 解析、光栅器、build-map）
  db/          数据库迁移与种子
```

### 地图生成管线

```
campus/buildings.json   733 栋楼（真实轮廓）
campus/graph.json       3045 段路（真实路网）
campus/osm.xml.gz       湖 / 林地 / 公园 / 球场
campus/places.json      原始地点 + 地标锚点
        ↓
scripts/game/build-map.mjs
        ↓
terrain.png       地形（草地、水体、林地、道路、边界雾）
bd-b0..3.png      楼栋四批次位图（按需加载）
veg-back/front.png 植被楼前楼后两层
buildings.svg     瘦矢量层（标签、地标、点击热区）
places.json       地点数据
map-meta.json     投影参数
```

### 接口清单

| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/api/game/bootstrap` | 地点、今日委托、玩家状态、小队、同行推荐 |
| GET/POST | `/api/game/session` | 获取/创建玩家 |
| PATCH | `/api/game/me` | 更新昵称、头像、小队 |
| POST | `/api/game/visit` | 记录到访（可带设备定位，核验是否在现场） |
| POST | `/api/game/stories` | 发布故事 |
| POST | `/api/game/stories/[id]/like` | 点赞/取消 |
| POST | `/api/game/quests/[id]/accept` | 接取委托 |
| POST | `/api/game/quests/[id]/answer` | 猜谜回答 |
| POST | `/api/game/quests/[id]/claim` | 领取纪念章 |
| GET | `/api/game/places/[id]` | 地点详情 |
| POST | `/api/game/places` | 开发者：命名未命名楼 |
| PATCH | `/api/game/places/[id]` | 开发者：改名/改简介 |
| DELETE | `/api/game/places/[id]` | 开发者：删除地点 |
| POST | `/api/game/squads` | 创建小队 |
| GET | `/api/game/weather` | 实时天气 |
| GET | `/api/game/route?from=&to=` | 步行路线；也可用 `to=&fromLng=&fromLat=` 从设备位置出发 |
| GET | `/api/game/bingyan` | 冰岩数据 |

---

## 文档

- **产品需求（PRD）**：[`product/README.md`](product/README.md)
- **实现说明**：[`src/README.md`](src/README.md)
- **玩法与管线细节**：[`docs/GAME.md`](docs/GAME.md)
- **当前状态与验证记录**：[`docs/STATUS.md`](docs/STATUS.md)
- **5 分钟演示脚本**：[`docs/DEMO.md`](docs/DEMO.md)
- **本地搭建与常见问题**：[`docs/SETUP.md`](docs/SETUP.md)

---

## 素材与数据来源

| 来源 | 内容 |
|------|------|
| 校园 OSM 离线快照 | 楼栋轮廓、路网、水体、林地 |
| 冰岩开放平台 | 账号、课表、球局、校园热点 |
| open-meteo | 实时天气 |
| `feat/hust-pixel-campus-prototype` 分支 | 像素美术、印章、头像、照相亭 |
| `pics` 分支 | 地点卡插画、楼栋参考、吉祥物、分类图标 |
| Wikimedia Commons | 种子故事的真实校园照片（CC BY-SA，见 `public/game/assets/stories/CREDITS.md`） |

---

## 旧版工具

原来的校园地图工具（分类上色、步行/骑行导航、自建 POI）保留在根路由 `/`，
代码在 `src/map/`、`src/matching/`、`src/app/`，使用方式不变：

```bash
pnpm seed    # 离线构建校园数据
pnpm demo    # 起开发服务器（默认 3000）
```
