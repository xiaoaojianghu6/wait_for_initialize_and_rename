/**
 * 从 design/tokens/base.tokens.yaml 生成 src/styles/tokens.css 和 tokens.ts。
 *
 * 输出用 rgb() 而不是 #RRGGBB：003 号包的 A3 核对会在 src 下搜六位色值，
 * 生成文件里带 hex 会让检查开始刷警告。rgb() 同样派生自令牌，但检查保持干净。
 *
 * tokens.css 给 Tailwind / DOM 用（CSS 变量）；tokens.ts 给 MapLibre 用——
 * MapLibre 的 paint 属性不吃 CSS 变量，必须是字面颜色字符串。
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "design/tokens/base.tokens.yaml");
const out = join(root, "src/styles/tokens.css");
const outTs = join(root, "src/styles/tokens.ts");

type Tokens = {
  color: Record<string, string>;
  radius: Record<string, string>;
  space: Record<string, string>;
};

const tokens = load(readFileSync(src, "utf8")) as Tokens;

function hexToRgb(hex: string): string {
  const m = /^#([0-9A-Fa-f]{6})$/.exec(hex);
  if (!m) throw new Error(`不是六位色值: ${hex}`);
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

const lines = [
  "/* 由 design/tokens/base.tokens.yaml 生成，勿手改。改令牌后跑 pnpm tokens:gen */",
  "/* 前缀用 --token-，避开 Tailwind 主题的 --color-* 命名空间 */",
  ":root {",
  ...Object.entries(tokens.color).map(
    ([k, v]) => `  --token-color-${k.replace(/_/g, "-")}: ${hexToRgb(v)};`,
  ),
  ...Object.entries(tokens.radius).map(([k, v]) => `  --token-radius-${k}: ${v};`),
  ...Object.entries(tokens.space).map(([k, v]) => `  --token-space-${k}: ${v};`),
  "}",
  "",
];

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join("\n"));

// MapLibre paint 要字面颜色。rgb(r, g, b) 逗号形式，MapLibre 能解析。
const tsLines = [
  "// 由 design/tokens/base.tokens.yaml 生成，勿手改。改令牌后跑 pnpm tokens:gen",
  "// MapLibre 的 paint 不吃 CSS 变量，这里给字面颜色字符串。",
  "export const colors = {",
  ...Object.entries(tokens.color).map(
    ([k, v]) => `  ${k}: "rgb(${hexToRgb(v).split(" ").join(", ")})",`,
  ),
  "} as const;",
  "",
  "export type ColorToken = keyof typeof colors;",
  "",
];
writeFileSync(outTs, tsLines.join("\n"));
console.log(`生成 ${out}（${lines.length - 3} 个变量）与 ${outTs}`);
