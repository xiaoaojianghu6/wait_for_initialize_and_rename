/**
 * 匹配引擎。
 *
 * 两步：硬过滤（拦掉不合适的，并说明为什么拦）+ 打分（排序，并说明每一分
 * 从哪来）。被拦掉的候选也要返回——「为什么没匹配上」和「为什么匹配上了」
 * 同样重要，演示时要能逐条讲清楚。
 *
 * 规则匹配只吃选项式字段。自由文本字段走语义路径（见 semantic.ts），
 * 不允许把自由文本解析成选项再回来做规则匹配。
 */
import { haversine } from "@/map/graph/route";
import type { Item } from "./item";

export type Reason = {
  code: string;
  label: string;
  /** 对总分的贡献，可以为负 */
  delta: number;
  /** 具体数字证据：分钟数、距离、等级差 */
  detail: Record<string, string | number>;
  source: "rule" | "semantic";
};

export type Block = {
  code: string;
  label: string;
  detail: Record<string, string | number>;
};

export type MatchContext = {
  /** 注入时钟，禁止在引擎里调 Date.now()，否则演示不可复现 */
  now: Date;
  /** 按条目查地点坐标。placeId 为 null 时返回 null */
  coordOf: (item: Item) => { lng: number; lat: number } | null;
  /** 路网可达性查询：两点间步行分钟数。返回 null 表示算不出来 */
  walkMinutes: (
    from: { lng: number; lat: number },
    to: { lng: number; lat: number },
  ) => number | null;
};

export type Candidate = {
  item: Item;
  /** 地点坐标。placeId 为 null 时没有 */
  coord: { lng: number; lat: number } | null;
};

export type MatchResult = {
  candidateId: string;
  verdict: "match" | "blocked";
  score: number;
  reasons: Reason[];
  blockedBy: Block[];
};

export type SceneConfig = {
  key: string;
  label: string;
  /** 选项式字段的受控词表。界面上渲染成下拉/单选 */
  vocab: Record<string, string[]>;
  /** 自由文本字段。界面上渲染成输入框，匹配时走语义 */
  freeformFields: string[];
  /** 场景自己的硬过滤。返回 null 表示通过，返回 Block 表示拦掉 */
  filters: (a: Item, b: Item, ctx: MatchContext) => Block[];
  /** 场景自己的打分。返回理由数组，总分是 delta 之和 */
  scorer: (a: Item, b: Item, ctx: MatchContext) => Reason[];
};

/** 通用硬过滤：方向相反 + 时间窗重叠 */
function commonFilters(a: Item, b: Item): Block[] {
  const blocks: Block[] = [];
  if (a.side === b.side) {
    blocks.push({
      code: "H_SIDE",
      label: "都是同一侧，凑不到一起",
      detail: { side: a.side },
    });
  }
  if (!(new Date(a.whenStart) < new Date(b.whenEnd) && new Date(b.whenStart) < new Date(a.whenEnd))) {
    blocks.push({
      code: "H_TIME",
      label: "时间窗不重叠",
      detail: { a: `${a.whenStart} ~ ${a.whenEnd}`, b: `${b.whenStart} ~ ${b.whenEnd}` },
    });
  }
  return blocks;
}

export function match(
  scene: SceneConfig,
  item: Item,
  candidates: Candidate[],
  ctx: MatchContext,
): MatchResult[] {
  const out: MatchResult[] = [];

  for (const c of candidates) {
    if (c.item.id === item.id) continue;
    const blocks = [
      ...commonFilters(item, c.item),
      ...scene.filters(item, c.item, ctx),
    ];

    if (blocks.length) {
      out.push({
        candidateId: c.item.id,
        verdict: "blocked",
        score: 0,
        reasons: [],
        blockedBy: blocks,
      });
      continue;
    }

    const reasons = scene.scorer(item, c.item, ctx);
    out.push({
      candidateId: c.item.id,
      verdict: "match",
      score: reasons.reduce((s, r) => s + r.delta, 0),
      reasons,
      blockedBy: [],
    });
  }

  // 确定性排序：分数降序，同分按 id 升序。不这样做演示两次结果会不一样。
  out.sort((x, y) => y.score - x.score || x.candidateId.localeCompare(y.candidateId));
  return out;
}

/** 直线距离兜底，仅在算不出路网时间时用，且必须在理由里标明是估算 */
export function straightMeters(
  a: { lng: number; lat: number } | null,
  b: { lng: number; lat: number } | null,
): number | null {
  if (!a || !b) return null;
  return Math.round(haversine([a.lng, a.lat], [b.lng, b.lat]));
}
