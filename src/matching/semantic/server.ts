/**
 * 服务端选语义通道。默认是词面相似（零依赖、离线可用）。
 *
 * 想用本地小模型：先跑 `pnpm semantic:setup` 装一次，再用 `RENHE_SEMANTIC=bge` 起服务。
 * 没装、装坏了、模型缺失，都退回词面相似，页面上的标签会如实跟着变，不会假装是语义理解。
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LEXICAL, type SemanticProvider } from "./index";

type EmbedModule = {
  label?: string;
  similarity?: (a: string, b: string) => Promise<number> | number;
};

let cached: SemanticProvider | null = null;

async function loadBge(): Promise<SemanticProvider | null> {
  const file = join(process.cwd(), ".semantic", "embed.mjs");
  if (!existsSync(file)) return null;

  try {
    const mod = (await import(pathToFileURL(file).href)) as EmbedModule;
    if (typeof mod.similarity !== "function") return null;
    const similarity = mod.similarity;
    const provider: SemanticProvider = {
      key: "bge",
      label: mod.label ?? "语义相似（本地 bge-small-zh）",
      similarity: (a, b) => similarity(a, b),
    };
    // 自检一次：模型坏了在这里就退回，不要等到用户点匹配才炸
    const probe = await provider.similarity("一起去看电影", "想找人看电影");
    if (!Number.isFinite(probe)) return null;
    return provider;
  } catch (error) {
    console.warn(`本地小模型语义通道没起来，退回词面相似：${(error as Error).message}`);
    return null;
  }
}

export async function semanticProvider(): Promise<SemanticProvider> {
  if (cached) return cached;
  if (process.env.RENHE_SEMANTIC !== "bge") {
    cached = LEXICAL;
    return cached;
  }
  cached = (await loadBge()) ?? LEXICAL;
  return cached;
}

/** 测试用：清掉缓存，让改过 env 的下一次调用重新判断。 */
export function resetSemanticProvider(): void {
  cached = null;
}
