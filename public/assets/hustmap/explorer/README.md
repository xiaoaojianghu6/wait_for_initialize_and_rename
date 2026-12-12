# 探索界面插画

`journal-cover.webp` 从用户提供的 HTML 参考附件 `da0041ee-bc33-4b21-943c-f87ea4aec9fe/已粘贴的文本.txt` 的 `.journal-cover` 内联 WebP 原样解码提取。用途为个人探索手帐的装饰封面，不是地图底图或导航数据。未裁切、重绘或重新编码。

输入是附件中的 `data:image/webp;base64`；输出是解码后的相同 WebP 字节。可用 Python 标准库 `base64.b64decode` 从该 CSS 背景 URI 重新提取。环境为 Codex 本地文件工具/Python；不需要生成式模型或外部服务。封面色彩来自附件插画本身，周围 UI 色彩仍由 `design/tokens/base.tokens.yaml` 派生。

本轮只提取手帐封面，没有把参考中的静态校园 JPG 或百分比点位接到真实地图上。用户明确要求参考其功能块与风格；不作额外著作权、许可或真实建筑精度声明。
