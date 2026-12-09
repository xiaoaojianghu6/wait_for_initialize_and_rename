/**
 * 匹配引擎。
 *
 * 三层：硬拦（不能配的，直接给原因）→ 规则分（选项）→ 语义分（自由文本）。
 *
 * 分数构成，满分 74：
 * - 区域：同区 +8，跨区 −8，有一方没填 0
 * - 选项（种类以外，每项）：一致 +6，不一致 −6，最多两项
 * - 时间重合：0 到 6（每 10 分钟 1 分）；有一方时间都行时这项 0 分，不拦
 * - 选项里选「不确定」的，这项不加不扣
 * - 文本相似：相似度 × 60
 *
 * 详细地点的步行时间不参与打分，只在对接成功后作为信息展示。
 * 相同输入结果完全一致：分数降序，同分按条目 id 升序，被拦的排在后面按 id 升序。
 */

import { ANY_CHOICE, isExpired, isTimeAny, overlapMinutes, STATE_LABEL, type Item } from "./item";
import { storyText, type Profile } from "./profile";
import { getScene } from "./scenes";
import { AREA_LABEL } from "./zones";

export type Candidate = {
  item: Item;
  profile: Profile;
  /** 这条条目已经撮合成功的人数（只有供应侧带人数上限时有用） */
  acceptedCount: number;
};

export type MatchContext = {
  now: Date;
  similarity: (a: string, b: string) => number | Promise<number>;
  /** 语义通道的说明，界面上要原样显示 */
  semanticLabel: string;
};

export type Reason = {
  code: string;
  label: string;
  delta: number;
  detail: string;
  source: "rule" | "semantic";
};

export type Block = {
  code: string;
  label: string;
  detail: string;
};

export type MatchResult = {
  candidateId: string;
  verdict: "match" | "blocked";
  score: number;
  reasons: Reason[];
  blockedBy: Block | null;
};

export const WEIGHT = {
  area: 8,
  choice: 6,
  overlapMax: 6,
  semantic: 60,
} as const;

/** 供应侧带人数上限时还剩几个名额；没有上限返回 null */
export function slotsLeft(item: Item, acceptedCount: number): number | null {
  if (item.side !== "supply" || item.payload.peopleMax == null) return null;
  return Math.max(0, item.payload.peopleMax - acceptedCount);
}

/** 参与语义匹配的文本：条目的自由文本 + 发布人的全部自我介绍（一句话 + 分项） */
export function matchText(item: Item, profile: Profile): string {
  return [...Object.values(item.freeform), storyText(profile)].filter(Boolean).join(" ").trim();
}

function blocked(candidateId: string, block: Block): MatchResult {
  return { candidateId, verdict: "blocked", score: 0, reasons: [], blockedBy: block };
}

/**
 * 第一条命中的硬拦原因，没有则返回 null。顺序固定，所以同一个候选永远给同一个原因。
 * 申请对接时也用它把关，保证「能配上的」和「能申请的」是同一套规则。
 */
export function incompatibility(base: Candidate, cand: Candidate, now: Date): Block | null {
  const a = base.item;
  const b = cand.item;
  if (a.id === b.id) return { code: "H_SELF", label: "自己", detail: "这是你自己发的条目" };
  const kindA = a.choices.kind;
  const kindB = b.choices.kind;
  // 名额满了的条目状态是「已撮合」，对带上限的供应侧要说清是名额满了
  const full = slotsLeft(b, cand.acceptedCount) === 0;
  if (b.state !== "open") {
    if (full) {
      return {
        code: "H_FULL",
        label: "名额已满",
        detail: `对方「${kindB}」的 ${b.payload.peopleMax} 个名额已满`,
      };
    }
    return { code: "H_STATE", label: "已结束", detail: `对方条目${STATE_LABEL[b.state]}` };
  }
  if (isExpired(b, now)) {
    return { code: "H_EXPIRED", label: "已过期", detail: "对方条目的结束时间早于现在" };
  }
  if (a.side === b.side) {
    const side = a.side === "supply" ? "供应" : "需求";
    return { code: "H_SIDE", label: "方向相同", detail: `两边都是${side}，配不上` };
  }
  if (kindA !== kindB) {
    return { code: "H_KIND", label: "种类不同", detail: `你是「${kindA}」，对方是「${kindB}」` };
  }
  const overlap = overlapMinutes(a, b);
  if (overlap !== null && overlap <= 0) {
    return { code: "H_TIME", label: "时间不重合", detail: "两边挑的时间段没有重叠" };
  }
  if (full) {
    return {
      code: "H_FULL",
      label: "名额已满",
      detail: `对方「${kindB}」的 ${b.payload.peopleMax} 个名额已满`,
    };
  }
  return null;
}

function areaReason(a: Item, b: Item): Reason {
  if (!a.area || !b.area) {
    const detail = a.area ? "对方没填区域" : b.area ? "你没填区域" : "两边都没填区域";
    return { code: "R_AREA", label: "区域", delta: 0, detail, source: "rule" };
  }
  if (a.area === b.area) {
    return {
      code: "R_AREA",
      label: "同区",
      delta: WEIGHT.area,
      detail: `都在${AREA_LABEL[a.area]}`,
      source: "rule",
    };
  }
  return {
    code: "R_AREA",
    label: "跨区",
    delta: -WEIGHT.area,
    detail: `你在${AREA_LABEL[a.area]}，对方在${AREA_LABEL[b.area]}`,
    source: "rule",
  };
}

function choiceReasons(a: Item, b: Item, fields: string[], labels: Record<string, string>): Reason[] {
  return fields.slice(0, 2).map((field) => {
    const va = a.choices[field];
    const vb = b.choices[field];
    const base = { code: `R_CHOICE_${field.toUpperCase()}`, label: labels[field] ?? field, source: "rule" as const };
    if (!va || !vb) {
      return { ...base, delta: 0, detail: "有一方没选，不加不扣" };
    }
    if (va === ANY_CHOICE || vb === ANY_CHOICE) {
      return { ...base, delta: 0, detail: "有一方说不确定，这项不挑" };
    }
    if (va === vb) {
      return { ...base, delta: WEIGHT.choice, detail: `都是「${va}」` };
    }
    return { ...base, delta: -WEIGHT.choice, detail: `你是「${va}」，对方是「${vb}」` };
  });
}

function overlapReason(a: Item, b: Item): Reason {
  const minutes = overlapMinutes(a, b);
  if (minutes === null) {
    const who = isTimeAny(a) && isTimeAny(b) ? "两边" : "有一边";
    return {
      code: "R_OVERLAP",
      label: "时间都行",
      delta: 0,
      detail: `${who}时间都行，不卡时间`,
      source: "rule",
    };
  }
  return {
    code: "R_OVERLAP",
    label: "时间重合",
    delta: Math.min(WEIGHT.overlapMax, Math.round(minutes / 10)),
    detail: `时间重合 ${minutes} 分钟`,
    source: "rule",
  };
}

async function semanticReason(base: Candidate, cand: Candidate, ctx: MatchContext): Promise<Reason> {
  const ta = matchText(base.item, base.profile);
  const tb = matchText(cand.item, cand.profile);
  const head = { code: "R_SEMANTIC", label: "文本相似", source: "semantic" as const };
  if (!ta || !tb) {
    return { ...head, delta: 0, detail: "有一方没写自由文本或自我介绍，不加不扣" };
  }
  const raw = await ctx.similarity(ta, tb);
  const sim = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
  return {
    ...head,
    delta: Math.round(sim * WEIGHT.semantic),
    detail: `${ctx.semanticLabel} ${sim.toFixed(2)} × ${WEIGHT.semantic}`,
  };
}

/**
 * 给 base 匹配候选。候选必须和 base 同场景（不同场景没有可比性，调用方过滤）。
 * 返回值包含被拦的候选和原因，调用方要一并展示。
 */
export async function match(
  sceneKey: string,
  base: Candidate,
  candidates: Candidate[],
  ctx: MatchContext,
): Promise<MatchResult[]> {
  const scene = getScene(sceneKey);
  if (!scene) throw new Error(`未知场景: ${sceneKey}`);

  const ownExpired = isExpired(base.item, ctx.now);
  const results: MatchResult[] = [];

  for (const cand of candidates) {
    if (ownExpired) {
      results.push(
        blocked(cand.item.id, {
          code: "H_EXPIRED_OWN",
          label: "这条已过期",
          detail: "你的条目结束时间早于现在，匹配已停止",
        }),
      );
      continue;
    }
    const block = incompatibility(base, cand, ctx.now);
    if (block) {
      results.push(blocked(cand.item.id, block));
      continue;
    }
    const reasons: Reason[] = [
      areaReason(base.item, cand.item),
      ...choiceReasons(base.item, cand.item, scene.compareFields, scene.fieldLabels),
      overlapReason(base.item, cand.item),
      await semanticReason(base, cand, ctx),
    ];
    const score = reasons.reduce((sum, r) => sum + r.delta, 0);
    results.push({ candidateId: cand.item.id, verdict: "match", score, reasons, blockedBy: null });
  }

  return results.sort((x, y) => {
    if (x.verdict !== y.verdict) return x.verdict === "match" ? -1 : 1;
    if (x.score !== y.score) return y.score - x.score;
    return x.candidateId < y.candidateId ? -1 : x.candidateId > y.candidateId ? 1 : 0;
  });
}
