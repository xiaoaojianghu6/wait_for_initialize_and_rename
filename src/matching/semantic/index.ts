/**
 * 语义通道。
 *
 * 自由文本（活动内容、要求、具体情况）加自我介绍走这里，结果乘 60 主导排序。
 * 选项走规则，两条路并行不互转——把自由文本映射成选项再匹配是制造假精确。
 *
 * 默认通道是词面相似：零依赖、离线、确定。
 * 可选的 bge-small-zh 通道在服务端按需加载，见 semantic/server.ts。
 */

import { lexicalSimilarity } from "./lexical";

export type SemanticKey = "lexical" | "bge";

export type SemanticProvider = {
  key: SemanticKey;
  /** 界面上原样显示的说明。必须如实说清它是什么 */
  label: string;
  /** 0 到 1 的相似度 */
  similarity: (a: string, b: string) => number | Promise<number>;
};

export const LEXICAL: SemanticProvider = {
  key: "lexical",
  label: "词面相似（字符 n-gram 余弦，不是语义理解）",
  similarity: lexicalSimilarity,
};

export { lexicalSimilarity, tokenize } from "./lexical";
