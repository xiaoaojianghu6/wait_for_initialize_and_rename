# HUSTmap V1.0 地图美术实施报告

日期：2026-12-11（Asia/Shanghai）。实施目录：`C:/Users/Caesa/.codex/worktrees/hustmap-v1/mapnew`；分支 `mapnew`；HEAD `80aaadb848c775f8709767422c272d65eae26acc`。本轮变更留在工作区，未提交、未合并、未推送，未修改 main。

## 交付状态

**已完成并测试通过**：L1 全校园暖色像素风配色、八类建筑区分、道路/绿化/水域/校外遮罩；独立 POI 资源登记和安全降级；样式完整重载后的源、图层与动态状态恢复；现有搜索、地点详情、POI 点击、步行及骑行接口连接。

**因素材不合格而暂缓**：food、sport、service、study 四类候选均未批准；购物、公交缺少对应素材。正式运行继续使用原有圆点和标签。没有为追求接入数量降低审核标准，也没有增加美术素材。

**仅完成接口**：三栋地标的稳定 ID 注册、metadata/PNG/人工审查门槛、展示与导航点分离、anchorUV 换算和 zoom 准备接口。L3 渲染安装器和三栋实际展示未完成，均禁用、无图片请求。

**有条件通过的验证项**：定位拒绝权限时的反馈正常；真实校内定位成功分支未验证。完成 360px/390px 浏览器模拟，非手机真机测试。移动端模拟 DPR≈1，默认桌面 DPR=1.25；工具没有 DPR 2/3 配置能力，未把它们写成通过。未进行设备帧率或首屏时延的性能基准。

## 实际修改文件

逐文件清单见 [CHANGED_FILES.txt](CHANGED_FILES.txt)，排除了进入工作区时已有的未跟踪 SOURCE_AUDIT。

| 文件 | 内容 |
| --- | --- |
| `design/tokens/base.tokens.yaml` | 八类建筑色及 15 个地图环境令牌；保留全局 UI 主色 |
| `src/styles/tokens.ts`、`src/styles/tokens.css` | 令牌生成物 |
| `src/map/layers/registry.ts` | 步行/骑行路网配色，保留几何、过滤、线宽和虚线 |
| `src/map/art/palette.ts` | 已核对 Positron 层的配色规则，未知层安全保留原色 |
| `src/map/art/asset-registry.ts` | 六类 POI、三栋地标、资源状态、PNG 与 metadata 门槛 |
| `src/map/art/poi-icons.ts` | 类别映射、加载/尺寸/重复注册保护、共享原 pois 源的 symbol 规格 |
| `src/map/art/landmark-layer.ts` | 地标准备接口；默认空，未安装地标图层 |
| `src/map/art/art-layer-manager.ts` | 样式生命周期、取消旧安装、卸载清理和恢复回调 |
| `src/components/MapView.tsx` | 原安装体改为可重复安装回调；恢复状态、保护点击、接入配色与 POI 模块；骑车按钮同步已有算路 mode |
| `src/map/art/palette.test.ts`、`assets.test.ts`、`art-layer-manager.test.ts` | 新增 20 项测试 |
| `public/assets/hustmap/README.md` | 正式资源入口约定；目前无 PNG |
| `docs/mapnew/ASSET_REVIEW.md` | 候选资源审查、类别映射、地标登记与待办 |
| `docs/mapnew/IMPLEMENTATION_REPORT.md`、`docs/mapnew/evidence/*` | 本报告及真实运行/保护检查证据 |
| `product/prototypes/hustmap-v1-evidence/*` | 实际浏览器运行截图 |
| `pheromone/packets/gdc-20261211-001.yaml`、`pheromone/ACTIVE.yaml` | 设计决策与交接索引 |

进入工作区时已有的 `docs/mapnew/SOURCE_AUDIT.md` 原样保留，不属于本轮新增内容。William 的原租约未改动；本轮在用户批准的隔离 mapnew 工作区实施，没有推送集成。

## L1 与图层生命周期

建筑继续使用真实 Polygon；教学、学院、公共服务、宿舍、食堂、体育、住宅、其他保留八类区分，原有色差测试未放宽。底图只匹配核实的 layer ID、type、source 和 source-layer，修改背景、道路、绿地、树林、水域与文字颜色，不生成道路等级或改变拓扑。

现有层序保留：外部底图 → 校外遮罩 → 建筑地面/填色/轮廓/楼名 → 步行与骑行路网 → 校车 → POI/群组/活动 → 热度/标注 → 开发预览 → 路线白色描边 → 路线主线。获批 POI 符号如启用，将置于 route-casing 之前。起终点继续使用原 HTML Marker；本轮没有添加大幅装饰图层遮盖道路。

`styledataloading` 立即使前一轮安装失效并中止数据请求；`style.load` 安装当前样式资源。源/层/图片注册有存在检查，异步返回后检查是否仍属于当前样式；卸载移除两个生命周期监听并中止任务。完成后增加 mapReady revision，使原有 React effects 重放路线、标注、热度、开发预览、分类、图层开关、出行方式和搜索标签缩放。相同路线在重载时不再触发 fitBounds，镜头不跳回。

原 POI 圆点与属性不删除；新 symbol 与圆点共用 pois 源，点击沿用原地点详情及“到这里去”。普通点击与开发框选会先排除尚未恢复的层，避免重载间隙查询不存在的层。

发现并修复一处原有连接错误：骑车按钮此前只调用 setTravel，算路 mode 始终为 walk。现对 walk/ride 同步 setMode，直接调用原接口。没有修改 A*、图数据或既有“部分路段下车推行”的策略。

## POI 与地标资源

| 原有字段条件 | 美术类 | 当前处理 |
| --- | --- | --- |
| category=canteen | food | 候选未批准，原标记 |
| category=shop | shopping | 素材缺失，原标记 |
| kind=bus_stop/bus_station | transport | 素材缺失，原表示 |
| category=sports | sport | 候选未批准，不新增图标 |
| category=print/parcel/charging | service | 候选未批准，原标记 |
| kind=library | library（study 候选） | 候选未批准，不把所有 public 当图书馆 |
| 未知、停车、门、入口等 | 无 | 原标记/原层过滤安全回退 |

四类候选存在平滑降采样、透明边缘、边距及小尺寸可读性问题，详情见 [ASSET_REVIEW.md](ASSET_REVIEW.md)。正式新增 PNG 数量 **0**、图片字节增量 **0**、默认图片请求 **0**。生产登记全部为 draft/missing；测试 fixture 不代表人工批准素材。

| 地标 | 稳定建筑 ID | 当前状态 |
| --- | --- | --- |
| 东九教学楼 | way/1023544717 | draft；displayAnchor、navigationPoint、metadata 均空 |
| 主校区图书馆 | way/1023153414 | draft；准备接口，未展示 |
| 光谷体育馆 | way/1023153563 | draft；准备接口，未展示 |

东九原地点中心 `[114.42112470810812,30.51581644594595]` 确在原 Polygon 外。已单独以 160×160 网格最大化到轮廓边的最短距离，算出建筑内部参考点 `[114.421251208125,30.5151743875]`，约距轮廓 14.8 米，点内检查为 true。这个点只是**图片展示位置的候选参考**，并非已审核图片的落地点或导航入口；尚无合格 PNG 时不能替代人工 anchorUV 审核。见 [计算记录](evidence/east9-anchor-reference.json)。原地点、建筑轮廓和导航数据均未改，默认不启用地标。

## 基线与最终自动检查

锁定安装采用 `corepack pnpm@10.28.2 install --frozen-lockfile --ignore-scripts`；本机默认 pnpm 12 安装曾被 ERR_PNPM_IGNORED_BUILDS(esbuild) 拒绝，记录保留。改用 pnpm 10.28.2 的锁定安装成功，未改项目配置或锁文件；实际测试和构建证明当前预编译工具链可用。中间误用默认 pnpm 导致一次 node_modules 重建，开发页面因此短暂报告 polygon-clipping 的 ENOENT；最终已恢复依赖并重新完成检查。独立新开的生产浏览器会话日志为空（error/warn均无），见 production-browser-logs.json。

| 检查 | 修改前 | 最终 |
| --- | --- | --- |
| pnpm typecheck | exit 0 | exit 0 |
| pnpm test | 155/155，通过；0 fail/skip | 175/175，通过；0 fail/skip |
| pnpm build | exit 0 | exit 0 |
| git diff --check | 无代码变更 | exit 0 |

命令由 `corepack pnpm@10.28.2` 执行；没有删改原测试。原 19 个测试文件逐一 SHA256 对比全部相同。新增测试覆盖五类底图行为（配色/未知层/幂等/边界）、POI 映射和未知字段、实际 MapLibre style-spec 及 featureFilter 校验、图片 404/尺寸/重复/过期返回、地标稳定 ID/metadata/anchorUV/zoom/审批门槛，以及生命周期的重复安装、取消、错误与卸载。生命周期单元测试验证回调契约；真实状态重放另由浏览器验证。

175 项完整输出、类型检查和构建日志见 [evidence](evidence/)。首页生产构建输出为页面 309 kB、First Load JS 411 kB；这是构建体积，不能等同首屏耗时或手机帧率。

## 真实浏览器验收

使用真实 Next 应用及 MapLibre WebGL；浏览器模拟，不是真机。开发验收使用临时同源 iframe 工具，通过按钮触发 `setStyle(...,{diff:false})` 和实际资源加载；观察由页面输出 DOM 快照、真实截图与服务日志取得。仅内存注入非空测试状态，没有写 campus、没有 seed。临时 HTML 和 React 测试入口已从交付工作区移除，归档只在本机临时证据目录。

| 场景 | 实际结果 |
| --- | --- |
| 校园总览 | 建筑、道路、绿地、水域、校外遮罩可见，保留真实矢量地图 |
| 缩放 | 通过实际地图双击放大及验收工具缩小，楼名/道路随 zoom 正常显示 |
| 分类筛选 | 学生宿舍/公共服务切换与取消；快照确认 buildings-fill 分类条件变化 |
| 地点搜索 | 搜索南大门与东九教学楼，选择真实结果 |
| POI 点击 | 点击文印中心原标记，显示“华中科技大学文印中心 / 打印店”；“到这里去”进入原导航流程 |
| 步行 | 南大门→东九，HTTP200、2208米、界面28分钟 |
| 骑行 | 同端点HTTP200、2583米、界面11分钟；保留72米下车推行提示；360px/390px均验证 |
| Style Reload | 完整替换及快速连续替换后，镜头/全部 sources/自定义 layers/图片集合/Marker 数量均与重载前相等；无重复层 |
| 非空动态状态 | route63坐标、notes1、annotations1、dev-line3、dev-region1；分类teaching、隐藏POI、骑行隐藏ways-foot均恢复 |
| PNG 缺失 | 使用同一 registerPoiImages 加载实际不存在的本地PNG，服务404；返回loaded=0，pois-circle保留，路线/Marker继续显示 |
| 定位 | 点击原定位按钮后“拿不到定位权限”，界面恢复可操作；真实校内成功分支待验证 |
| 390px | 分类面板、开关、底栏、导航、骑行提示可操作；document宽390、scrollWidth390，无横向溢出 |
| 360px | 搜索列表、地图双击缩放、导航端点选择、步行/骑车切换及提示可操作 |

图片集合比较的生产前提为**空集合**，不能当成“正式 PNG 在浏览器重载后成功重注册”的证据。已批准 PNG 的注册、清空后重注册及迟到结果保护由单元测试覆盖；待正式素材获批后还需真实图片视觉回归。

清理临时入口、执行生产构建后，已重新启动生产服务并在独立新浏览器会话检查总览与图层面板，未出现 error/warn。

验收中的一次临时工具按钮在地图入口尚未就绪时点击，产生了 fixture 自身的 TypeError；等待地图就绪后重新操作成功。该工具未交付，不能把这个错误写成产品源码 Bug，也没有隐藏这次失败尝试。

## 截图

- [校园总览](../../product/prototypes/hustmap-v1-evidence/overview.jpg)
- [POI 原详情](../../product/prototypes/hustmap-v1-evidence/poi-detail.jpg)
- [360px 骑行](../../product/prototypes/hustmap-v1-evidence/mobile-360-ride.jpg)
- [390px 分类](../../product/prototypes/hustmap-v1-evidence/mobile-390-filter.jpg)
- [390px 骑行](../../product/prototypes/hustmap-v1-evidence/mobile-390-ride.jpg)
- [实际 404 降级](../../product/prototypes/hustmap-v1-evidence/reload-missing.jpg)

## 数据保护与兼容性

原始 campus 目录的 **17 个文件**修改前后逐文件 SHA256 完全一致，未新增 campus 文件。完整哈希见 [campus-before.json](evidence/campus-before.json)、[campus-after.json](evidence/campus-after.json)、[preservation-check.json](evidence/preservation-check.json)。核心文件：

| 文件 | 前后相同的 SHA256 |
| --- | --- |
| campus/buildings.json | 793691538deb5135810a8b24adc90b33504a941166969cf752106281e3bf6ea7 |
| campus/places.json | e2e8b73ac0019ed127d61807640c7ef199980a3a0833c40737d3f230aebb3f3a |
| campus/graph.json | e8399acfc6a06711bf3067ea8049a363b0fed4b5017b67966ee9ea4b1aa1571e |
| campus/boundary.json | 3a34d687405c7651425d694bf762b9005c46af09fb840a001c821ca79ce1ae93 |

package.json、pnpm-lock.yaml、原 SOURCE_AUDIT、原租约均未改；无新增依赖。地图构造参数、初始视角、定位坐标转换、A*、导航入口及校园 API 数据结构未改。运行时 Renhe 目录使用独立临时路径；地图相关接口只读验收，未覆盖演示数据。未终止其他分支服务，仅停止本轮自己启动的3201开发进程用于生产构建，然后在同端口启动生产版。

## 启动与交接

当前演示：[http://127.0.0.1:3201](http://127.0.0.1:3201)。本轮启动的生产服务保持运行。

```powershell
Set-Location 'C:\Users\Caesa\.codex\worktrees\hustmap-v1\mapnew'
corepack pnpm@10.28.2 install --frozen-lockfile --ignore-scripts
corepack pnpm@10.28.2 build
$env:RENHE_DATA_DIR = Join-Path $env:TEMP 'hustmap-art-runtime'
corepack pnpm@10.28.2 start --hostname 127.0.0.1 --port 3201
```

如果当前3201服务仍在运行，无需再次启动；自行新开服务请换空闲端口。完整本机原始日志、临时工具及截图归档：`C:/Users/Caesa/AppData/Local/Temp/hustmap-art-AMGoOu`。

## 未完成事项与已知风险

1. 四类 POI 候选未达发布标准，购物/公交缺素材，当前都不是正式像素图标展示。需要合格小尺寸 PNG 和人工审核，不能仅改 approved 标记绕过审核。
2. 三栋地标只有准备接口，缺分层 PNG、完整 metadata、来源审核、图片落地点与显示比例审核。后续还需接渲染安装器，并验证道路遮挡、点选与资源实际重载；不应宣称三栋已展示。
3. 东九内部参考点不是正式图片锚点，也不是已确认导航入口；原地点中心问题未通过改坐标掩盖。
4. 真实校内定位成功、DPR2/3、手机真机与定量性能未验证。本轮不以浏览器宽度模拟代替这些证据。
5. 骑行仍沿用已有“优先骑行、部分路段下车推行”规则，不是严格禁入所有步行路段的引擎。相关代码/数据未改，若要改变需独立导航任务。
6. 底图仍依赖 OpenFreeMap 在线样式/瓦片。配色规则依据2026-12-11核对的 Positron 元数据；上游改名会安全保留原色，需要后续复核。
7. 样式完整重载期间允许底图短暂重新绘制，不承诺零闪烁；已验证恢复后的状态一致，没有做量化帧率或加载耗时结论。

本轮可交付 L1、POI 接入与降级、生命周期和导航交互修正；正式美术 PNG 展示及上述环境验证保持明确未完成状态。
