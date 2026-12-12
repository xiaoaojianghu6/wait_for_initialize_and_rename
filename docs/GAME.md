# GAME · HUSTory 的实现说明

这份文档写给两类人：想接着改代码的人，和想知道「这东西是怎么做出来的」的评委。
产品介绍与怎么玩看根目录 [`README.md`](../README.md)。

## 1. 玩法规则

### 到访

- 「我到了」写入 `visits`，同一天同一地点只记一次（`day` 用 `Asia/Shanghai` 的日期）。
- 到访是前置条件：没到过这里，不能留下故事。
- 到访数决定「我的」里的第一个数字，也是「同路人」的推荐依据。
- **现场核验**（`domain/geo.ts`）：请求带上设备定位 `lng/lat/accuracy` 时，服务端用 `judgeOnsite`
  裁决——离地点中心 ≤100 米且精度 ≤150 米才记为 `kind = "onsite"`，并写入 `visits.geo_m`；
  同一天先有演示到访、后到现场，会把那一条升级为 onsite。定位缺失、过期或精度太差时照旧记普通到访，不影响玩法。

### 故事与占领

- 故事必须绑定当前地点（前端只允许在已到访的地点卡里写），标题 ≤ 32 字、正文 ≤ 500 字，图片只接受 `http(s)`、`blob:`、`data:image`。
- 点赞写 `story_likes`，取消点赞删行；每次点赞变化都重算该地点的占领者：
  点赞数最高的故事作者成为占领者，平票时取更早发布的那条。
- `place_owners` 保存「地点 → 当前占领故事」，JSON 由仓储写入，读取时 JOIN 出作者名。
- 首次成为某个地点的占领者时，写一条 `achievements`（地点称号），称号可以佩戴。

### 小队

- 种子小队两个：冰岩小队、定向越野小队，可以加入和退出。
- 也可以自己建一个（2–20 字），建队后自动入队；同队的人在「可能同路的人」里多算一层关系。

### 委托

委托是静态定义 + 每人一份进度：

```
available --accept--> active --(条件满足)--> ready --claim--> claimed
```

- `starter` 新生报到集章：南大门 → 主校区图书馆 → 中心操场，三站都盖印后领章。
- `riddle` 湖畔谜邮：先猜地点（答案 `lake`），再去喻家湖，两步都完成后领章。
- `observer` 树下采风：到青年园，并在青年园留下一条故事。
- 接取后才计进度；领取只能一次。纪念章由 `profile-stamps.js` 用 16×16 像素矩阵画出来。

### 背包、头像与小队的边界

- 头像三参数 `look / tone / item`，由 `domain/avatar.ts` 校验取值范围，默认昵称「同学 XXXX」。
- 小队是玩家身上的一个外键，加入/退出就是 PATCH 一个字段；小队人数与同行推荐都从 `players` 聚合。
- 同行推荐：共同去过的地点数 + 同小队 1 分，降序取前 6，只给「至少有一个共同地点」的人。

## 2. 数据模型

SQLite（Node 内置 `node:sqlite`），迁移在 `scripts/db/migrations/0001_init.sql`。

| 表 | 关键列 | 说明 |
|----|--------|------|
| `places` | id, seq, name, tier, blurb, category, kind, sprite, source, x, y, lng, lat, building | 由 `public/game/data/places.json` 灌入；x/y 是画布像素 |
| `squads` | id, name, motto, seq | 种子：冰岩小队、定向越野小队；也可以自己建 |
| `players` | id, name, look, tone, item, squad_id, title, current_place_id, demo | demo 玩家用来展示「别人占着」的效果 |
| `stories` | id, place_id, author_id, title, body, image, likes, created_at | likes 是冗余计数，真值是 `story_likes` |
| `story_likes` | story_id, player_id, created_at | 主键 (story_id, player_id) |
| `place_owners` | place_id, story_id | 占领者当前归属 |
| `visits` | player_id, place_id, day | 主键 (player_id, place_id, day) |
| `achievements` | player_id, place_id, title, created_at | 首占时写入 |
| `quest_progress` | player_id, quest_id, progress, goal, state, accepted_at, claimed_at | 状态机落库 |
| `mail_letters` | id, place_id, from_name, title, body, parent_id, claimed_by | 地点信箱（NPC 种子信 + 回信链） |
| `app_meta` | key, value | 种子版本等元信息 |

`pnpm db:reset` 会删库、迁移、灌种子；种子地点名必须与 `places` 表里的名字一致，否则跳过并打印。

## 3. 接口

统一信封：

```json
{ "ok": true, "data": {} }
{ "ok": false, "error": { "code": "not_found", "message": "..." } }
```

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/game/bootstrap` | 地点（带 visited/owner/achievement）、今日委托、我、小队、同行、最新故事 |
| GET/POST | `/api/game/session` | 取会话 / 用昵称新建玩家 |
| PATCH | `/api/game/me` | 昵称、头像三参数、小队 |
| POST | `/api/game/visit` | 到访；body 可带 `lng/lat/accuracy`，返回 `geo: { meters, onsite } 或 null` |
| POST | `/api/game/stories` | 留故事 |
| POST | `/api/game/stories/[id]/like` | 点赞切换 |
| POST | `/api/game/quests/[id]/{accept,answer,claim}` | 委托三步 |
| GET | `/api/game/places/[id]` | 地点详情（故事、占领者、到访、成就、委托进度） |
| GET | `/api/game/route?from=&to=` | 真实步行路线，复用 `src/map/graph/route.ts` 的 `planRoute`；改成 `to=&fromLng=&fromLat=` 则从设备位置出发（`from` 可省） |
| GET | `/api/game/bingyan` | 冰岩账号、今日课表、球局、热点 |
| GET | `/api/game/weather` | 校园天气（open-meteo，缓存 30 分钟，失败不阻塞页面） |
| POST | `/api/game/squads` | 建小队（2–20 字，创建者自动入队） |


## 4. 地图生成管线

入口 `scripts/game/build-map.mjs`，跑一次约 2 秒，产出四份文件：

```
public/game/assets/map/terrain.png     1646×833 / 2046×1233（随外扩而变化）
public/game/assets/map/bd-b0..3.png   596 栋楼分四批栅格化位图
public/game/assets/map/buildings.svg   标签、地标、点击热区（楼体已栅格化）
public/game/data/places.json           397 个地点，含画布坐标与地标类型
public/game/data/buildings-registry.json  楼栋登记表（开发者模式命名的校验源）
public/game/data/map-meta.json         width/height/metersPerPixel/origin/kx/ky
public/game/assets/map/veg-back.png   楼后植被位图
public/game/assets/map/veg-front.png  楼前植被位图
```

### 4.1 投影

- 1 像素 = 2.5 米；`kx = cos(中纬度) × 111320 / MPP`，`ky = 111320 / MPP`。
- `origin` 是画布左上角经纬度；前端 `x = (lng - origin.lng) × kx`、`y = (origin.lat - lat) × ky`。
- 外扩 `MARGIN_M = 760` 米，边界外才有地方画「未探索」的雾。

### 4.2 地形

顺序：草地底 → 公园 → 林地 → 山体明暗 → 球场 / 跑道 → 水体 → 道路 → 边界雾（内侧雾带 + 外侧云絮）。**树不再画进地形光栅**，而是作为实体和楼栋一起输出（见 4.4）。

- 半分辨率光栅化再 2 倍放大，得到像素边缘；噪声用 `valueNoise(x, y, cell, seed)`，注意 cell 传 1，别再传 seed 当 cell（曾经因此把雾糊成纯色）。
- 边界：`boundMask` 填边界多边形，外部按雾色混合并加云絮；内侧 `bands = [34,22,14,8,4]×SS` 叠五圈渐隐雾。
- 云雾素材：`public/game/assets/fog/cloud-1.png`、`cloud-2.png`（图像模型生成、去空边、高斯软化），在边界 bbox 外铺 5 团 `<image>`。**不要在 SVG 里给它们加动画**：任何常驻动画都会让整张地图每帧重绘，帧率从 52 掉到个位数。

### 4.3 楼栋

- 跳过：露天运动场（`open` 正则含 操场/足球场/篮球场/网球场/排球场/球场/田径/泳池/看台/体育场），以及「质心落在球场里且不是真场馆」的建筑。真场馆白名单 `VENUE = 光谷体育馆 / 韵苑体育馆 / 游泳馆 / 球类馆 / 健身馆 / 体育部仓库 / 东体育馆 / 西体育馆`。这一条挡掉了 141 个看台、棚子、器材房，**操场上不会再盖房子**。
- 挤出：按环的有向面积定外法线，只画朝南的墙；三面墙色 `WALL_BY_CAT`，屋顶色 `ROOF_BY_CAT` 再按 `hash2` 混色。
- 细节：屋檐外挑、瓦纹 pattern、凸多边形画屋脊、屋顶水箱/空调/楼梯间、宿舍阳台横带与栏杆点、面向镜头墙开门（门头雨棚 + 门前一步台阶）、每排窗加窗台线、外墙空调外机、墙脚压深、西北受光边。
- 窗户合并：同一栋楼的窗不再一扇一条路径，而是合并成亮窗 / 玻璃两条 path 加一条窗台 path，否则六千多扇窗会把 DOM 拖垮。
- 校史馆单独一套墙色与墨绿屋顶，正面加四根柱廊 + 三角山花。
- 输出按 `data-b` 分组：0 学院与教学楼、1 宿舍、2 食堂/运动/公共、3 其余。

### 4.4 植被、地标与细节

- 植被实体：`scripts/game/lib/veg.mjs` 生成树 / 灌木 / 花草 / 草丛，符号有 `plane`（梧桐）、`plane-gold`（约 22% 的秋色梧桐）、`camphor`、`ginkgo`、`pine`、`fir`、`bush`、`flower`、`grass`；当前密度约 1000 棵树（用户反馈后收了两轮，避免盖楼），渲染成楼前 / 楼后两张位图。
- 落地规则：`blocked()` 检查建筑（9 点采样）、水体、道路、球场、边界，**球场和跑道上不长树**；行道树沿 graph 边按 7×SS 步长种。
- 遮挡：楼栋和植被按落点 y 排序，树按「楼前 / 楼后」拆成 `veg-front.png` / `veg-back.png` 两张位图夹在楼图层前后，因此树能挡楼、楼也能挡树，不是两层贴图。
- 地标：`markSvg` 画成 gate / statue / bust / ball / obelisk / pavilion 等矢量件，与楼栋同图层，`zoomLevel ≥ 1` 才显示。已有南大门、毛泽东像、爱因斯坦胸像、四年顶个球、建校纪念碑、胡吉伟纪念碑、孔子像、老子像、醉晚亭（`manual` 像素坐标）。
- 地点卡插画：pics 分支的透明底像素插画（东九楼、图书馆、校史馆、光谷体育馆、南一楼、逸夫楼、集锦园、百景园、沁苑、韵苑、源湖、荷塘、醉晚亭等），存 `public/game/assets/landmarks/`。

### 4.5 前端分层显示

- `useCamera` 维护 `cam{x,y,s}`，`fit` 是最小缩放；`rel = cam.s / fit`。
- 楼栋批次按 `rel` 阈值（1.12 / 1.3 / 1.55 / 1.85）加入，缩回时按相反阈值移除（会真正淡出，不是只加不减）。
- 楼名在 `rel ≥ 1.12` 时按 tier 淡入；宿舍楼不出单独名字，只留园区名。
- 地标在 `zoomLevel ≥ 1` 弹出，细节精灵在 `zoomLevel ≥ 2` 出现；花草和草丛标 `vg-mini`，低缩放时隐藏。
- 性能：批次弹出动画结束后稳定 60fps。两个历史教训——不要在常驻元素上挂无限动画（地图圆点曾经用 `box-shadow` 脉冲，把整幅 SVG 每帧重绘成 4fps）；六千扇矢量窗在 scale 变化时触发整幅重光栅化（缩放 26fps），因此楼栋按批次用 rsvg-convert 栅格成 `bd-b0..3.png`，前端首屏只加载前两批，放大到对应层级才拉后两批（缩放 54fps，手机实测 61fps）。

## 5. 冰岩接入

`src/bingyan/client.ts` 是唯一的出口，只跑在服务端（`server-only`）。

- 有 key 才发请求；无 key 直接返回带说明的降级结果。
- `getResult` 保留冰岩自己的错误体：404「还没有同步课表，请在 Hustoday App 的 设置 → 课表云同步 上传本学期课表」、503「背后的校园服务暂时不可用」都会原样出现在 UI 里。
- 成功结果缓存 5 分钟，超时 8 秒。
- 地点匹配在 `server/bingyan/adapter.ts`：先把「东九楼 C101」这类教室名归一到「东九楼」，再按名字长度降序做包含匹配；匹配不到就只显示课程名，不硬塞地点。

一个 key 对应一个冰岩账号。演示时想换身份，换 key 重启即可；玩家身份与冰岩账号是两套 id，通过「改用 HUSToday 昵称」把展示名对齐。

### 5.6 天气限定章

- `domain/weather.ts` 的 `weatherStamp(code)` 把 open-meteo 的 weather code 映射成限定章：95+ 雷雨章、85/86 与 71–77 踏雪章、45/48 雾行章、51–67 与 80–82 听雨章，其余天气不盖。
- 到访接口先取当天天气再落库（`server/weather.ts`，30 分钟缓存），`special_stamps` 表按 (player, day, kind) 去重。
- `GAME_WEATHER_CODE` 环境变量可以固定天气，用于本地联调和演示。

### 5.7 小队定向越野

- `domain/squad-activity.ts` 的 `pickCheckpoints(places, seed, count, minGap)`：用 FNV-1a 把「小队 + 日期 + 地点」哈希成稳定排序，取 3 个 tier<=2、两两间距 140px 以上的点；间距凑不够时放宽补位，tier3 永不入选。
- 服务端在 bootstrap 里算 `squadActivity`：同队同一天同一条路线，进度按「今天队内谁到过这个点」实时统计，不存路线。
- 前端在档案页的小队区展示「今日小队路线」，每个点显示今天到过的队友，按钮直接发起真实步行导航。

### 5.8 站内提醒

- bootstrap 里带 `notices`：近 7 天别人给我故事点的赞（点赞人、地点、标题、时间），足迹面板顶部展示。
- 不做推送：冰岩接口没有对外发通知的能力，只做进站可见的提醒，点击直接打开对应地点。


### 5.9 地图故事气泡与地标命中区（延续队友 587e286）

- `bootstrap` 的 `storiesByPlace[*].topStory` 是每个地点点赞最高的一条故事（`base_likes + story_likes` 计数，`topStoryByPlace`）；地图在 zoomLevel>=2 时给有故事的地点渲染队友 story-bubbles.css 的便签气泡，四类像素小图标（学习=书签、风景=树叶、运动=跑鞋、生活=咖啡杯）来自她 app.js 的 `storyTokens`，`bubble-like` 可直接点赞（`api.like` + refresh）。
- `#footprints [data-footprint]`：生成器给 36 个地标各画一个不可见命中椭圆（`FOOTPRINT_R` 特例湖/山/广场的大小），点击直接开地点卡，选中时 `.is-focused` 高亮（map-labels.css 的延续）。
- `FEAT_LABELS = {library, yujia-lake, south-gate, field, yujia-hill}` 五个重点地名全程可见；`.map-world[data-zoom="0"] .veg-front{opacity:0}` 让楼前树在总览时让位给建筑。
- 树密度较上一版减半（FSTEP 6*SS keep .8、PSTEP 9*SS keep .62、GSTEP 11*SS、行道树 step 9*SS keep .68，建筑排除 pad 3.2），当前 4019 棵树 + 649 灌木 + 209 花草 + 903 草丛。
- 调色板对齐 9019cf5：水体 creek #53adab 系、校外雾蓝 mist #c2d9e6 系。

### 5.10 探索手账（React 版队友 journal）

- 「我的档案」改为手账 modal（panels.tsx 的 `Journal`），复用她 profile.css 的全套 journal 样式：封面 portrait（点击开照相亭）、称号按钮 + picker（`titleOptions`，佩戴走 `PATCH /api/game/me {title}`）、三格统计、成就图鉴。
- 图鉴收录 24 个有插画的地标，按她分支的四类分页（学习 5 / 风景 12 / 运动 3 / 生活 4）；earned = `me.achievements` 的 placeId，图鉴小图用 `/game/assets/landmarks/<sprite>-sm.png`，选中卡可 去看看 / 佩戴此称号。
- 右栏：偏好总结（`me.preferences.categories` 前 4 名画 journal-meter）、我的故事（`bootstrap.me.myStories`，点行跳地点）、委托纪念章、我的形象（三 select + 照相亭）、小队与同行（PeoplePanel）。
- `PLACE_TITLES` 扩到 25 个地点称号（南一楼元老、泳池飞鱼、百景园干饭王、醉晚亭听雨人等）。

### 5.11 定位与导航松鼠

- **定位**：`client/useGeolocation.ts` 封装 `navigator.geolocation`（`locate()` 取一次、`startWatch()` 持续跟随，9 秒兜底超时，`status` 区分 idle / requesting / ok / denied / unavailable）。
  浏览器只在**安全来源**（localhost 或 https）下提供定位；局域网 http 访问时按钮会提示拿不到权限，其余功能不受影响。
- **采用与否**在客户端和服务端各判一次：客户端 `usableFix` 要求定位新鲜（30 秒内）、精度 ≤150 米、落在地图范围附近，桌面浏览器按 IP 给出的几公里级定位直接丢弃；服务端 `judgeOnsite` 再独立裁决，不信任客户端结论。
- **不改动「先到才能发」**：点定位不会改写 `me.currentPlaceId`，发布故事仍然要求先点「我到了」。
- **导航**（`client/map/RouteWalker.tsx`）：点「去这里」立刻先用所在地点画一条路线（不等定位）；若已有可用定位，则改用 `routeFromPoint` 从真实位置出发并持续跟随，定位被投影到路线上（`projectOnto`）。
  没有定位时按压缩过的时间预览整条路线（6–14 秒）。离终点 60 米内提示一次「到啦」。
- **性能**：松鼠的位置每帧直接写 `style.left/top`，不经过 React；只有「还剩多少米」变化时才更新横幅。迈步动画只用 `translate`/`scale`，
  遵守 4.5 节「常驻元素不挂重绘型动画」的约定；稳定后 60fps。
- 相关常量都在 `domain/geo.ts`：`ONSITE_RADIUS_M=100`、`ARRIVE_RADIUS_M=60`、`MAX_ACCURACY_M=150`、`FIX_TTL_MS=30000`。

## 6. 测试与验证

- 规则层：`pnpm test`（`node:test`），覆盖到访去重、点赞重算占领者、委托状态机、头像参数、手账统计、天气限定章、小队路线，以及定位的现场核验（近 58 米算在现场、192 米不算、精度 5 公里不算）、定位入参校验、30 秒新鲜度、到达阈值。
- 类型：`pnpm typecheck`。
- 浏览器：Playwright 脚本在 `/tmp/gametest`（不进仓库），覆盖桌面与 390×844：
  - 委托接取 → 到访 → 写故事 → 点赞 → 足迹出现印章；
  - 放大到 542 栋、缩回 0 栋；
  - 地标 12 个、楼名 111 个、细节精灵全部加载；
  - 搜索「图」能出结果并飞到地点；
  - 冰岩卡片显示真实错误文案；
  - 定位：模拟「南大门」坐标并授权 → 出现位置点、地点卡显示真实距离（531m）→「去这里」后横幅为「从你的位置出发」→ 把坐标分步挪到目的地，松鼠跟着走并提示「到啦」→「我到了」返回 `geo.onsite = true`；不授权时提示拿不到权限，路线改为预览动画；390×844 下定位按钮可见、无横向溢出；
  - console 与 pageerror 均为空。

## 7. 探索线路（怎么走到今天）

1. 11 日晚：拉下队友的 `feat/hust-pixel-campus-prototype`，确认它是「设计样机」——视觉和情绪结构可继承，数据与后端要重做。
2. 12 日凌晨：先做底图实验，验证「真实 GeoJSON → 像素底图」可行；同时明确 AI 只做地标与细节，不画地形。
3. 12 日凌晨到清晨：立三层框架（domain / server / client）、node:sqlite 落库、十个接口跑通；地图生成器重写两轮（真实湖形、路网分级、批次分组、边界雾）。
4. 12 日上午：楼栋分批弹出与回收、地标矢量件、楼名分层、到访/故事/点赞/委托接后端。
5. 12 日中午：接冰岩账号、课表、球局、热点；小队与同行推荐；地图搜索。
6. 12 日下午：生成并引入细节精灵（树、长椅、车、灯），把「大地图不真实」的问题用真实数据 + 细节密度补回来。
7. 收尾：README、本文档、测试与部署说明。

## 8. 已知限制

- 课表依赖冰岩账号是否上传过课表；未上传时卡片显示上传指引，不是 bug。
- 球局接口当前 upstream 503，前端按降级处理，接口恢复后无需改代码。
- 热点没有地点和时间字段，地点靠标题与正文前 300 字做词典匹配，可能匹配不到。
- 占领者与故事目前是单机演示数据（13 个种子玩家），没有做多人实时。
- 地标是矢量示意，不是对实物的精确建模；比例按「放大后能认出来」调。
- 设备定位依赖浏览器的 Geolocation 权限和安全来源（localhost / https）；室内或关闭定位服务时精度可能不足，此时到访按普通到访记录，导航走路线预览。
- 生成器对 OSM 数据的脏多边形比较敏感（超大 relation、跨校区 bbox），新增数据后建议先看 `trees / water / buildings` 三个计数是否异常。
