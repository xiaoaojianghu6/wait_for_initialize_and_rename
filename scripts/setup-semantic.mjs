#!/usr/bin/env node
/**
 * pnpm semantic:setup：给人和层装本地小模型语义通道（可选增强，不装也能演示）。
 *
 * 装的东西都在 .semantic/（已进 .gitignore，不进根 pnpm i）：
 *   - @huggingface/transformers，只在这个目录里装
 *   - bge-small-zh-v1.5 的 int8 ONNX（约 24 MB，从 ModelScope 下载）
 *   - embed.mjs：把模型包成一个 similarity(a, b) 函数
 *
 * 装完把环境变量 RENHE_SEMANTIC=bge 打开，接口就会用它；没装或加载失败自动退回词面相似。
 * 只自检不安装：node scripts/setup-semantic.mjs --check
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dir = join(root, ".semantic");
const modelDir = join(dir, "models", "bge-small-zh-v1.5");
const embedFile = join(dir, "embed.mjs");
const REPO = "onnx-community/bge-small-zh-v1.5-ONNX";
const FILES = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/model_quantized.onnx",
  "onnx/model_quantized.onnx_data",
];

const EMBED_SOURCE = `// 由 scripts/setup-semantic.mjs 生成，不要手改。
import { fileURLToPath, pathToFileURL } from "node:url";
import { env, pipeline } from "@huggingface/transformers";

env.localModelPath = fileURLToPath(new URL("./models/", import.meta.url));
env.allowRemoteModels = false;

export const label = "语义相似（本地 bge-small-zh）";

let extractor = null;
async function getExtractor() {
  if (!extractor) {
    extractor = await pipeline("feature-extraction", "bge-small-zh-v1.5", { dtype: "q8" });
  }
  return extractor;
}

export async function similarity(a, b) {
  if (!a.trim() || !b.trim()) return 0;
  const extractor = await getExtractor();
  const out = await extractor([a, b], { pooling: "cls", normalize: true });
  const dim = out.dims[1];
  let dot = 0;
  for (let i = 0; i < dim; i++) dot += out.data[i] * out.data[dim + i];
  return Math.max(0, Math.min(1, dot));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const close = await similarity("找一个人一起去看电影", "想找个人看电影");
  const far = await similarity("找一个人一起去看电影", "求代取快递到东九楼");
  console.log(\`相近句子相似度 \${close.toFixed(3)}，无关句子相似度 \${far.toFixed(3)}\`);
  if (!(close > far)) {
    console.error("自检失败：相近句子的相似度应当更高");
    process.exit(1);
  }
  console.log("本地小模型语义通道可用。启动服务时设 RENHE_SEMANTIC=bge 打开。");
}
`;

function run(cmd, args, cwd) {
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

function download(filePath) {
  const target = join(modelDir, filePath);
  mkdirSync(join(target, ".."), { recursive: true });
  if (existsSync(target) && statSync(target).size > 0) {
    console.log(`  已存在，跳过 ${filePath}`);
    return;
  }
  const url = `https://www.modelscope.cn/api/v1/models/${REPO}/repo?FilePath=${encodeURIComponent(filePath)}&Revision=master`;
  console.log(`  下载 ${filePath}`);
  run("curl", ["-fL", "--retry", "3", "--retry-delay", "2", "-o", target, url], root);
}

function selfCheck() {
  if (!existsSync(embedFile)) {
    console.error("没找到 .semantic/embed.mjs，先跑一次不带 --check 的安装。");
    process.exit(1);
  }
  run("node", [embedFile], root);
}

if (process.argv.includes("--check")) {
  selfCheck();
  process.exit(0);
}

mkdirSync(modelDir, { recursive: true });

const pkgFile = join(dir, "package.json");
if (!existsSync(pkgFile)) {
  writeFileSync(
    pkgFile,
    `${JSON.stringify(
      {
        name: "renhe-semantic",
        private: true,
        type: "module",
        dependencies: { "@huggingface/transformers": "4.3.2" },
      },
      null,
      2,
    )}\n`,
  );
}

console.log("1/3 安装 @huggingface/transformers（只在 .semantic/ 里）");
try {
  run("pnpm", ["install", "--dir", dir, "--ignore-scripts=false"], root);
} catch {
  console.log("pnpm 装失败，改用 npm 再试一次");
  run("npm", ["install", "--prefix", dir, "--no-audit", "--no-fund"], root);
}

console.log("2/3 下载 bge-small-zh-v1.5 的 int8 ONNX（约 24 MB）");
for (const file of FILES) download(file);

console.log("3/3 写入 embed.mjs 并自检");
writeFileSync(embedFile, EMBED_SOURCE);
selfCheck();
