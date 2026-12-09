/**
 * 词面相似：零依赖的字符 n-gram 余弦。
 *
 * 这是默认语义通道：离线、确定、不需要任何模型或 API key。
 * 它只认字面重合，同词不同意的文本会被判成相似，所以界面必须如实写
 * 「词面相似，不是语义理解」。要真语义理解，用可选的 bge 通道。
 */

const STOP_CHARS = new Set(
  "的了是在有和就都而及与着或我你他她它们这那个位次也还又很到说要去会能把被让给对从向用为以于但却因所吗呢吧啊哦嗯哈请想找".split(
    "",
  ),
);

/**
 * 切词：
 * - 中文先去掉虚词和常见动词（想、找、一起之类），再取相邻两字的二元组（权重 1）
 *   和单字（一元，权重 0.5）。单字保底，短文本不至于全不命中。
 * - 英文数字串整词一个 token（权重 1）。
 */
export function tokenize(text: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (token: string, w: number) => out.set(token, (out.get(token) ?? 0) + w);

  const lower = text.toLowerCase();
  for (const word of lower.match(/[a-z0-9]+/g) ?? []) add(`w:${word}`, 1);

  const chars = [...lower.replace(/[^\u4e00-\u9fff]/g, "")].filter((c) => !STOP_CHARS.has(c));
  for (let i = 0; i < chars.length; i++) {
    add(`c:${chars[i]}`, 0.5);
    if (i + 1 < chars.length) add(`b:${chars[i]}${chars[i + 1]}`, 1);
  }
  return out;
}

/** 余弦相似度，0 到 1。两边都空或没有任何 token 时为 0 */
export function lexicalSimilarity(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;

  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [token, w] of ta) {
    na += w * w;
    const other = tb.get(token);
    if (other != null) dot += w * other;
  }
  for (const w of tb.values()) nb += w * w;
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}
