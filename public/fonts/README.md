# 网页字体（人和 · 演示用）

本目录是 Next.js 演示应用自托管的网页字体，全部为 woff2（brotli 压缩，未退回 `.woff`）。
生成日期：2026-12-09。工具：`/Users/mac/miniconda3/bin/python`（fontTools 4.59.2、brotli 1.0.9）。

## 文件清单

| 文件 | 族 / 字重 | 字形数 | cmap 码位数 | 大小 |
|---|---|---|---|---|
| `NotoSerifSC-600.woff2` | Noto Serif SC SemiBold（`usWeightClass` 600） | 7637 | 7282 | 1,350,408 B（1.29 MB） |
| `NotoSerifSC-700.woff2` | Noto Serif SC Bold（`usWeightClass` 700） | 7637 | 7282 | 1,375,280 B（1.31 MB） |
| `Cinzel-500.woff2` | Cinzel Medium（`usWeightClass` 500） | 368 | 367 | 18,768 B |
| `Cinzel-600.woff2` | Cinzel SemiBold（`usWeightClass` 600） | 368 | 367 | 18,904 B |
| `Inter-latin-400.woff2` | Inter Regular（`usWeightClass` 400） | 518 | 230 | 23,664 B |
| `Inter-latin-500.woff2` | Inter Medium（`usWeightClass` 500） | 518 | 230 | 24,272 B |
| `Inter-latin-600.woff2` | Inter SemiBold（`usWeightClass` 600） | 518 | 230 | 24,452 B |
| `OFL-NotoSerifSC.txt` | 许可证文本（SIL OFL 1.1 全文） | — | — | 4,347 B |
| `OFL-Cinzel.txt` | 许可证文本（SIL OFL 1.1 全文） | — | — | 4,383 B |
| `OFL-Inter.txt` | 许可证文本（SIL OFL 1.1 全文） | — | — | 4,377 B |

单个 woff2 最大 1.31 MB，低于 3.5 MB 目标。

## 来源与许可证

| 字体 | 来源地址 | 版本 | 许可证 |
|---|---|---|---|
| 思源宋体 Noto Serif SC（可变字重 TTF） | `https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf`（25,125,512 B） | 2.003-H1 | SIL OFL 1.1，见 `OFL-NotoSerifSC.txt` |
| Cinzel 500 / 600 | 本机 `/Users/mac/Shared/resources/fonts/Cinzel/cinzel-500.ttf`、`cinzel-600.ttf` | 2.000 | SIL OFL 1.1，见 `OFL-Cinzel.txt` |
| Inter latin 400 / 500 / 600 | `https://cdn.jsdelivr.net/npm/@fontsource/inter@5/files/inter-latin-{400,500,600}-normal.woff2` | Inter 4.001 | SIL OFL 1.1，见 `OFL-Inter.txt` |

下载路径说明：思源宋体首选的 jsDelivr 地址返回 403（该文件超过 20 MB，jsDelivr 拒绝），改用 GitHub raw 经本机代理 `http://127.0.0.1:58337` 一次成功；Inter 与三份许可证文本均从 jsDelivr 直接取到。许可证正文取自 `https://raw.githubusercontent.com/google/fonts/main/ofl/{notoserifsc,cinzel,inter}/OFL.txt`。

版权行说明：三份许可证的版权行取自**实际交付字体二进制的 name 表 nameID 0**（随字体分发的原始声明），正文为标准 OFL 1.1 全文。其中 Cinzel 的版权行与 google/fonts 的 OFL.txt 完全一致；另两份与仓库 OFL.txt 首行不同（仓库分别写 `Copyright 2012 Google Inc. All Rights Reserved.` 与 `Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)`，交付字体分别写 `(c) 2017-2024 Adobe (http://www.adobe.com/).` 与 `Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)`）。三个字体均未声明 Reserved Font Name，子集沿用原族名，不触犯 OFL 第 3 条。

## 子集化命令

中间文件放在临时目录 `/tmp/fontwork/`（不随仓库提交）。

思源宋体（先子集后实例化，实例化在 7000 余字形上完成，耗时约 30 秒）：

```bash
PY=/Users/mac/miniconda3/bin/python
# A. 可变字体按目标字符集子集（保留 gvar 等变体表）
$PY -m fontTools.subset /tmp/fontwork/NotoSerifSC-VF.ttf \
  --unicodes-file=/tmp/fontwork/unicodes.txt \
  --layout-features='*' --name-IDs='*' --name-languages='*' \
  --output-file=/tmp/fontwork/sub_vf.ttf
# B. 实例化出静态字重 600 / 700
for w in 600 700; do
  $PY -m fontTools.varLib.instancer /tmp/fontwork/sub_vf.ttf wght=$w \
    --static --update-name-table -o /tmp/fontwork/inst-$w.ttf
done
# C. 输出 woff2
for w in 600 700; do
  $PY -m fontTools.subset /tmp/fontwork/inst-$w.ttf --flavor=woff2 \
    --unicodes-file=/tmp/fontwork/unicodes.txt \
    --layout-features='*' --name-IDs='*' --name-languages='*' \
    --output-file="/Users/mac/Projects/冰岩黑客松/人和/public/fonts/NotoSerifSC-$w.woff2"
done
```

Cinzel（保留全部字形，只做格式转换）：

```bash
for w in 500 600; do
  $PY -m fontTools.subset /Users/mac/Shared/resources/fonts/Cinzel/cinzel-$w.ttf \
    --flavor=woff2 --unicodes='*' --layout-features='*' \
    --name-IDs='*' --name-languages='*' \
    --output-file="/Users/mac/Projects/冰岩黑客松/人和/public/fonts/Cinzel-$w.woff2"
done
```

Inter：直接下载 fontsource 预切片，未二次子集化：

```bash
for w in 400 500 600; do
  curl -fL -o "Inter-latin-$w.woff2" \
    "https://cdn.jsdelivr.net/npm/@fontsource/inter@5/files/inter-latin-$w-normal.woff2"
done
```

`--name-IDs='*' --name-languages='*'` 用于保留 nameID 0/13/14（版权、许可证、许可证地址），满足 OFL 第 2 条。

## 思源宋体的字符集

`unicodes.txt` 由四部分取并集后与源字体 cmap 求交，共 7281 个码位：

1. ASCII 可打印 U+0020–007E（95）
2. Latin-1 补充 U+00A0–00FF（96）
3. 通用标点 U+2000–206F（源字体含 34）
4. CJK 符号和标点 U+3000–303F（64）
5. 全角形式 U+FF00–FFEF（源字体含 224）
6. GB2312 一级 + 二级汉字 6763 个（由 `bytes([0xB0..0xF7, 0xA1..0xFE]).decode('gb2312')` 枚举得到）
7. `人和/` 下 `src/`、`seed/`、`docs/`、`product/` 全部 93 个文本文件出现过的字符 1317 个（去重、剔除控制字符）

成品 cmap 为 7282 个码位，比目标集多 1 个：U+2264（≤），由 GSUB 闭包顺带带入，无害。

## 覆盖断言（交付前用 fontTools 加载成品逐字符检查）

`NotoSerifSC-600.woff2` 与 `NotoSerifSC-700.woff2` 结果一致，断言全部通过：

| 字符组 | 名义码位 | 源字体含 | 成品覆盖 | 缺失 |
|---|---|---|---|---|
| ASCII 可打印 | 95 | 95 | 95 / 95 | 0 |
| Latin-1 补充 | 96 | 96 | 96 / 96 | 0 |
| 通用标点 | 112 | 34 | 34 / 34 | 0 |
| CJK 符号和标点 | 64 | 64 | 64 / 64 | 0 |
| 全角形式 | 240 | 224 | 224 / 224 | 0 |
| GB2312 一级 + 二级 | 6763 | 6763 | 6763 / 6763 | 0 |
| 项目文本字符 | 1317 | 1317 | 1317 / 1317 | 0 |

唯一无法覆盖的是源字体本身就没有的 94 个码位，任何子集都不可能包含：

- 通用标点缺 78 个：U+2000–2001、2004–2009（各种宽度空格）、200B–200F、2017、201B、201F、2023–2024、2028–202F、2031、2034–2038、203D–2046、204A–205F、2060–206F。其中多数是未分配码位或不可见格式控制符。
- 全角缺 16 个：U+FF00、FFA0、FFBF–FFC1、FFC8–FFC9、FFD0–FFD1、FFD8–FFD9、FFDD–FFDF、FFE7–FFEF，均为 Unicode 未分配码位。

这 94 个码位在项目文本中没有出现（项目字符 1317/1317 全部命中源字体），所以演示不会有字形回退。

其他文件：Cinzel 两个 woff2 的 cmap 与源 TTF 完全一致（367 个码位、368 个字形全部保留）；Inter latin 三个 woff2 覆盖 ASCII 可打印全部 95 个字符，不含 CJK（latin 切片，中文由思源宋体承担）。
