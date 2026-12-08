/**
 * 服务端选语义通道。默认是词面相似（零依赖、离线可用）。
 * 本地小模型那条可选通道在 n7 里接进来，失败时这里退回词面相似。
 */

import { LEXICAL, type SemanticProvider } from "./index";

export async function semanticProvider(): Promise<SemanticProvider> {
  return LEXICAL;
}
