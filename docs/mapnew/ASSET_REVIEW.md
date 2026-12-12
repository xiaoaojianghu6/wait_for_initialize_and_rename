# HUSTmap 资产审查与当前接入状态

审查日期：2026-12-11。依据实际目录、已有生成记录、Pillow 9.2.0 只读解析和原图目视检查。未生成、修整或复制候选图片。此文件记录资产资格，不将代码测试通过写成美术审核通过。

## 结论

- 正式可启用的六类 POI PNG：**0 类**。现有四类语义匹配候选未满足像素网格、色数、留边等规范；购物袋和公交图标缺失。
- 正式可启用的三栋 L3 地标：**0 栋**。虽有命名生成 PNG，但缺逻辑像素交付、独立阴影、人工 metadata/anchor 与审核记录。
- 本次仅接入资产注册、映射和降级基础。生产注册表所有候选均无运行时 URL，默认不请求候选 PNG、不安装空图标层、不安装地标层，原 POI 圆点和建筑多边形继续生效。
- 未将 `approved` 写入任何实际候选。后续启用须由审核者提供正式文件与真实审核信息；测试里的 approved 仅为内存 fixture。

## 文件位置与分级

工程目录：`C:\Users\Caesa\.codex\worktrees\hustmap-v1\mapnew`。审查时 `public/assets/`、`public/pixel/`、`public/images/`、`docs/art-direction/` 以及根级 `pixel/`、`images/` 均不存在。`public/` 只有字体、头像和封面照片；本轮未复制候选素材到仓库。

外部候选根目录：`C:\Users\Caesa\Pictures\PPIO-Image-Studio`。

| 位置 | 分类 | 用途与限制 |
|---|---|---|
| `assets/icons/*@24.png`、`*@48.png`、`*@96.png` | POI 候选 | 真透明，需像素规范验收 |
| `assets/icons/preview.png` | 预览 | 1008×588，浅底和英文标签，不是生产图标 |
| `assets/icons/atlas.png`、`atlas.json` | 候选图集 | 444×228，96px 帧，尚无批准或正式 MapLibre sprite 配置 |
| `assets/buildings/building-*.png` | 地标生成草稿 | 不能直接宣称精确建筑复刻或正式交付 |
| `assets/buildings/_contact-sheet.png` | 预览 | 2268×1532，不透明背景和中文标题，不是生产地标 |
| `references/*.jpg` | 研究参考 | 七张1080×2414校园地图倾斜示意截图，不能直接发布为游戏资产 |
| `review/`、`assets/hybrid/hustmap-mockup.png`、其余风格板 | 设计预览 | 不是真实校园空间数据或正式建筑素材 |

## 六类 POI 与八类候选

下表路径均以 `C:\Users\Caesa\Pictures\PPIO-Image-Studio\assets\icons\` 为完整前缀；三种后缀 `@24.png`、`@48.png`、`@96.png` 均实际存在，尺寸分别为24×24、48×48、96×96。全部原始文件为 RGBA，alpha 范围0–255。24px八枚文件合计10,564字节。

| 文件前缀 | 原分类/物件 | 任务映射 | @24字节 | @24半透明像素 | @24全不透明RGB种数 | @24非零alpha留白（左上右下） |
|---|---|---|---:|---:|---:|---|
| `food` | 餐饮/面碗筷子 | 餐饮候选 | 1,239 | 238 | 57 | 1/1/1/1 |
| `tea` | 茶咖/杯子 | 不替代购物或交通 | 916 | 169 | 47 | 1/1/1/3 |
| `print` | 打印/打印机 | 生活服务候选映射 | 1,641 | 204 | 188 | 0/0/0/0 |
| `study` | 学习/打开的书 | 图书馆类别符号候选 | 1,298 | 186 | 167 | 0/2/0/2 |
| `sport` | 运动/篮球 | 运动候选 | 1,692 | 214 | 225 | 0/0/0/0 |
| `service` | 生活服务/扳手 | 生活服务候选 | 1,263 | 200 | 57 | 0/0/0/0 |
| `bike` | 车棚/自行车 | 不能冒充公交 | 1,483 | 233 | 116 | 0/2/0/2 |
| `charging` | 充电/插头闪电 | 生活服务候选映射 | 1,032 | 183 | 42 | 1/1/1/1 |
| 无 | 购物袋 | **缺失** | — | — | — | — |
| 无 | 公交车 | **缺失** | — | — | — | — |

可复核问题：

1. `assets/icons/README.md:12` 明确24px是自动降采样；`tools/slice_icons.py:51,65,66` 使用 LANCZOS。实测所有48/96px图均不等于24px的最近邻2/4倍图；不能仅凭文件名认定为24逻辑像素导出。
2. 大量半透明边缘和不同实色，不能认定满足无抗锯齿、最多4主体色、1px轮廓。实色统计包含轮廓与阴影，主体分区仍须人工验收，未把统计等同于已完成精确色数分割。
3. 实测留白未满足四边至少2逻辑像素透明边距。README:30承认自带接触投影。
4. 若未来审核通过且目标显示24逻辑像素，24/48/96物理尺寸分别应配pixelRatio 1/2/4；atlas的96px帧不能机械按README:48的pixelRatio 2当作24逻辑像素。

当前代码只做视觉映射，不改业务分类：`canteen→food`、`shop→shopping`、`sports→sport`、`print/parcel/charging→service`；`kind=library→library`，明确的`bus_stop/bus_station→transport`。parking、gate、entrance、未细分public和未知类别保持原有标记；不通过名称猜测所有公共服务都是图书馆。

## 三栋地标与额外校史馆草稿

完整前缀：`C:\Users\Caesa\Pictures\PPIO-Image-Studio\assets\buildings\`。

| 文件 | 对应建筑 | 尺寸 | 字节 | alpha范围 | 半透明像素 | 非零alpha bbox |
|---|---|---:|---:|---|---:|---|
| `building-dongjiu.png` | 东九教学楼 | 1536×1024 | 2,259,342 | 0–255 | 28,200 | [10,18,1525,1008] |
| `building-library.png` | 主图书馆 | 1280×1280 | 2,498,307 | 0–255 | 13,202 | [51,126,1223,1155] |
| `building-gym.png` | 光谷体育馆 | 1280×1280 | 1,682,659 | 0–255 | 12,540 | [89,284,1227,1015] |
| `building-history.png` | 校史馆，**本轮范围外** | 1280×1280 | 1,959,077 | 0–255 | 21,531 | [52,230,1218,1068] |

前三栋合计6,440,308字节（约6.14MiB），均为RGBA。文件SHA256与`generated/hust-assets/`相应模型输出一致，未发现后续规范化逻辑像素交付。

- 没有384×256东九逻辑图或256×256主图书馆/光谷馆逻辑图。东九1536×1024虽恰为4倍，其98,304个4×4块中44,702块非一致像素块，并非最近邻4倍图。另两栋1280图也不是规范的256逻辑像素最近邻5倍图。
- 东九四边实际像素留白为10/18/11/16；即便按4倍解释，仍小于16逻辑像素。另两栋即便按5倍解释，图书馆左右、体育馆右边也不足16逻辑像素。没有metadata，不能自行定倍数。
- 原图目视可见东九院落铺装及细地面外框；细碎纹理和抗锯齿也待修整验收。不能将README“无地块”等描述当成已通过目视检查的事实。
- 未找到`base.png`、`shadow.png`、`preview_4x.png`或`metadata.json`；无`approvalStatus`、人工`anchorUV`、来源审核、相机方向和未知部位记录。

长期关联仅采用原建筑ID；不以构建期数字place ID作为地标主键：

| 地标ID | 原建筑properties.id | 当前处理 |
|---|---|---|
| east9 | way/1023544717 | draft、无URL、displayAnchor/navigationPoint均null |
| main-library | way/1023153414 | draft、无URL、displayAnchor/navigationPoint均null |
| optics-valley-gymnasium | way/1023153563 | draft、无URL、displayAnchor/navigationPoint均null |

三个ID已由代码测试确认存在于当前`campus/buildings.json`。原数据不变。主Agent只读点在多边形内测试发现：东九当前place中心位于对应polygon外，不能直接拿作展示锚点或导航入口。展示位置和导航目的地必须独立核实，不能把图片中心当作入口；当前不填猜测坐标。

## 图像来源与实际目视检查

实际打开查看：`assets/icons/preview.png`，`food@24.png`、`sport@24.png`、`study@24.png`，`assets/buildings/_contact-sheet.png`、`building-dongjiu.png`，以及下列每栋第一张参考。未为审查新建图像或修改原图。

| 建筑 | 完整提示词记录路径 | 该记录的参考（根目录下） |
|---|---|---|
| 东九 | `C:\Users\Caesa\Pictures\PPIO-Image-Studio\prompts\2026-12-11T08-44-55-409Z-cb6f10b3.json` | `references\reference-2026-12-11T08-44-47-269Z-049ccc62.jpg`、`reference-2026-12-11T08-44-47-291Z-98f47b1b.jpg` |
| 主图书馆 | `C:\Users\Caesa\Pictures\PPIO-Image-Studio\prompts\2026-12-11T08-45-16-289Z-bbf3470c.json` | `references\reference-2026-12-11T08-44-47-333Z-f6bfb656.jpg`、`reference-2026-12-11T08-44-47-344Z-4917bbda.jpg` |
| 光谷体育馆 | `C:\Users\Caesa\Pictures\PPIO-Image-Studio\prompts\2026-12-11T08-57-29-488Z-49b4e467.json` | `references\reference-2026-12-11T08-44-47-303Z-09cc7513.jpg`、`reference-2026-12-11T08-44-47-313Z-824248d7.jpg` |

查看的参考能看见各栋名称、主校区和`map.hust.edu.cn`页面抬头，也能看见“本地图仅为示意，不代表实际边界”。身份线索存在，但参考是倾斜示意，不是精确三视图或权利证明。`assets/buildings/README.md:30–32`也明确缺严格正俯视与立面、遮挡部分简化、生成结构仍须人工对照。

## 研究规范与后续启用条件

研究包：`C:\Users\Caesa\Documents\Codex\2026-12-11\referenced-chatgpt-conversation-this-is-an\outputs\HUSTmap_研究与提示词包.md`。

| 研究包行号 | 适用要求 |
|---|---|
| 11、14–15 | 三种参考和来源记录；研究截图不自带发布、训练或商用许可 |
| 18 | 首批三栋与六类POI；证据不足仅候选草稿 |
| 21–23 | 逻辑尺寸、最近邻预览、留白、分离阴影、metadata与人工锚点 |
| 26 | 拓扑、体量、立面、风格参考分开，不混用另一栋楼 |
| 44–45 | 六类物件、24×24、1px描边、最多4主体色、2px透明边距、无抗锯齿 |
| 48–50 | pixelRatio、插画标记而非精确贴地、可信数据坐标、独立导航入口 |
| 53–60 | draft/approved、权利核查、设备/碰撞/重载验收，不称精确复刻 |
| 64 | 研究包本身未交付完整参考或最终生成资产 |

POI启用需实际PNG复核、批准记录、24逻辑像素与倍数、真实alpha和视觉审核。地标还需完整metadata、人工anchorUV、有效来源、独立本体/阴影同尺寸、固定building ID与分别核实的展示点/导航点。当前代码只接收审核信息，不负责自动将候选变为approved。

当前图层ID预留为`art-poi-icons`、`art-landmark-shadow`、`art-landmark-base`，地标source预留为`art-landmarks`。彩色PNG不设SDF；图像加载失败保留原标记；await之后检查生命周期，防止旧样式加载结果回写。当前0合格资源时不安装上述图片层。

## 已完成验证与边界

`src/map/art/assets.test.ts`覆盖类别回退、draft不请求、404加载降级、PNG尺寸/倍数校验、SDF关闭、重复注册、style重载迟到结果、metadata/anchor/zoom与稳定building ID。生成的POI symbol层使用MapLibre实际依赖的style-spec进行校验，并执行缺失kind/未知category/dupOfBuilding过滤验证。

这些测试不等同于PNG美术验收或真实浏览器/DPR验收。候选资产的发布资格仍未通过；当前真实应用中的颜色、交互和重载验证由整体验收报告单独记录。
