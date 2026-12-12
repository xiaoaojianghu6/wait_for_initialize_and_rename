# HUSTmap V1.1 美术资源

当前交互地图使用八类 POI、松鼠、三张像素建筑和原创 32×32 像素纹理。用户批准整图统一像素风并重绘三栋地标。原三张白色建筑插画保留为母版，运行时仅加载 `*-pixel.png`；其余九张用户提供 PNG 保持原字节和 Alpha。

发布说明：三张非运行时母版只保留本地副本，远程原件已在 `pics` 分支归档（链接见 JSON 清单）。本分支不重复提交这些母版，以遵守大素材外链规则；三张实际像素地标 PNG 均随代码交付。

```text
icons/{food,tea,print,study,sport,service,bike,charging}.png
landmarks/{east9,main-library,optics-valley-gym}-pixel.png  # 当前 L3
landmarks/{east9,main-library,optics-valley-gym}.png        # 保留母版
mascot/squirrel.png
textures/{grass,water,building,wood}.svg
```

三张像素建筑由内置 imagegen 依据母图与用户校园截图逐栋重绘，最终共 2,677,040 字节；未简单降采样母图。生成后没有裁切、缩放或 Alpha 清理。生成提示词、参考与复用步骤见 [V1.1_PIXEL_ASSETS.md](../../../docs/mapnew/V1.1_PIXEL_ASSETS.md)。视觉采用像素块与阶梯描边，文件含半透明边缘，不宣称严格索引色或固定 4× 网格。

POI @48 原件以 MapLibre `pixelRatio:2` 显示为 24×24 CSS px，分类规则位于 `src/map/art/poi-data.ts`，命中 163/577 个地点；八类覆盖不变。没有专用图或分类证据时沿用原表现，原圆点也是缺图/失败时的降级路径。

L3 已由 `landmark-assets.ts` 与 `landmark-layer.ts` 接入稳定建筑 ID。图片按实时建筑 footprint 等比缩放并补偿透明边距，保持三栋相对大小，受视口宽度上限约束；zoom ≥ 17.5 且锚点在视口附近才请求。图片地面 UV、Polygon 内展示点与原导航点分别保存，校园 Polygon 和路网不改。像素图加载失败时保留原建筑交互。

松鼠保留完整 452×706 文件，自动高度；桌面宽 68px，≤420px 时宽 58px。源图右缘的额外残片原样保留。

纹理定义与运行时 RGBA 共用 `src/map/art/pixel-textures.ts`，颜色来自 `design/tokens/base.tokens.yaml` 与生成的 `src/styles/tokens.ts`。SVG 仅供审核，运行时直接注册 RGBA。已有依赖下，令牌变化后运行 `node node_modules/tsx/dist/cli.mjs scripts/gen-tokens.ts`，再运行 `node node_modules/tsx/dist/cli.mjs scripts/gen-map-textures.ts` 可重生纹理。

后续像素强化使用 4px 逻辑网格的大块屋面、阶梯叶团与厚水波，替代原细横纹。保留原地图画布和中文清晰度，不对整张画布做低分辨率拉伸。当前地图界面已移除全局 MAP/MATCH 栏；像素 PNG 没有再次重绘或改字节。

尺寸、锚点、分类与素材边界见 [V1.1_ASSETS.md](../../../docs/mapnew/V1.1_ASSETS.md)；原 12 张母版和新增像素图的 SHA/Alpha、纹理 SHA 与校园数据保护记录见 [V1.1_ASSET_MANIFEST.json](../../../docs/mapnew/V1.1_ASSET_MANIFEST.json)。本目录不代替浏览器验收，V1.0 历史报告不重写。
