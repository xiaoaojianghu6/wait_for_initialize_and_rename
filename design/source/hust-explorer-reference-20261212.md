# 华科探索参考来源

用户在 2026-12-12 提供自包含 HTML，并要求参考其中功能块和风格，完成后自动提交远程。本目录的同名 HTML 是附件原字节归档，作为设计/交互参考，不是运行时入口。

视觉输入：奶油纸卡、木色像素边框、珊瑚发布按钮、青绿交互色、探索任务、地点故事、足迹和个人手帐。实现输出：`src/components/map-explore/` 与 `src/map/explore/`；颜色仍从 `design/tokens/base.tokens.yaml` 生成。地图底图、导航与原业务 API 继续采用当前项目实现，不复制参考的静态地图坐标、示意路线或模拟定位。

`public/assets/hustmap/explorer/journal-cover.webp` 从参考 `.journal-cover` 背景 WebP URI 原样提取。可用 Python 标准库 HTML/正则读取该 `data:image/webp;base64`，再用 `base64.b64decode` 得到原 WebP；无需第三方工具或图片重编码。参考文件可用标准浏览器打开，执行的是其中本地交互演示；其模型不是工程接口或安全规则的真源。

开发环境：现有 Node/TypeScript/React/MapLibre，固定 `corepack pnpm@10.28.2`，没有增加依赖。当前三张像素地标沿用已审核的生成素材，参考中的整张校园 JPG 没有替换真实 GIS。
