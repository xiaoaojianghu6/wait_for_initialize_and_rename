/**
 * 场景注册表。
 *
 * 新增一个场景只改这一份文件：声明受控词表、自由文本字段、硬过滤和打分。
 * 引擎和界面都不用动——这是「基座搭好之后各种功能都能挂上来」的意思。
 *
 * 三类典型：人找人（失物、代取）、人找团体（社团招新）、人找场地（场馆）。
 */
import type { Block, Reason, SceneConfig } from "../engine";
import type { Item } from "../item";

/** 可达性打分：算得出路网时间就用真实时间，算不出就明说未知 */
function reachReason(a: Item, b: Item, ctx: Parameters<SceneConfig["scorer"]>[2]): Reason[] {
  if (a.reachState !== "known" || b.reachState !== "known") {
    return [
      {
        code: "R_REACH_UNKNOWN",
        label: "地点识别不出，可达性未知",
        delta: -15,
        detail: { a: a.placeName, b: b.placeName },
        source: "rule",
      },
    ];
  }
  const ca = ctx.coordOf(a);
  const cb = ctx.coordOf(b);
  if (!ca || !cb) {
    return [
      {
        code: "R_REACH_UNKNOWN",
        label: "地点没有坐标，可达性未知",
        delta: -15,
        detail: { a: a.placeName, b: b.placeName },
        source: "rule",
      },
    ];
  }
  const minutes = ctx.walkMinutes(ca, cb);
  if (minutes === null) {
    return [
      {
        code: "R_REACH_NONE",
        label: "两点之间路网不连通",
        delta: -30,
        detail: {},
        source: "rule",
      },
    ];
  }
  // 走路时间越短分越高，封顶 20 分
  const delta = Math.max(0, 20 - minutes);
  return [
    {
      code: "R_REACH",
      label: `走过去 ${minutes} 分钟`,
      delta,
      detail: { minutes },
      source: "rule",
    },
  ];
}

/** 时间贴合度：两个时间窗重叠越多分越高 */
function overlapReason(a: Item, b: Item): Reason {
  const start = Math.max(new Date(a.whenStart).getTime(), new Date(b.whenStart).getTime());
  const end = Math.min(new Date(a.whenEnd).getTime(), new Date(b.whenEnd).getTime());
  const minutes = Math.round((end - start) / 60000);
  return {
    code: "R_OVERLAP",
    label: `时间重合 ${minutes} 分钟`,
    delta: Math.min(15, minutes / 4),
    detail: { minutes },
    source: "rule",
  };
}

/** 选项字段完全一致加分 */
function choiceMatchReason(
  a: Item,
  b: Item,
  field: string,
  weight: number,
  label: string,
): Reason {
  const same = a.choices[field] && a.choices[field] === b.choices[field];
  return {
    code: `R_CHOICE_${field.toUpperCase()}`,
    label: same ? `${label}一致：${a.choices[field]}` : `${label}不一致`,
    delta: same ? weight : -weight,
    detail: { a: a.choices[field] ?? "", b: b.choices[field] ?? "" },
    source: "rule",
  };
}

// ---------------------------------------------------------------- 人找人

/** 失物招领、代取快递这类：我有 / 我要 */
const pair: SceneConfig = {
  key: "pair",
  label: "人找人",
  vocab: {
    kind: ["失物招领", "代取快递", "代排队", "借东西", "组队"],
  },
  freeformFields: ["description"],
  filters(a, b) {
    const blocks: Block[] = [];
    if (a.choices.kind !== b.choices.kind) {
      blocks.push({
        code: "H_KIND",
        label: "不是同一类事",
        detail: { a: a.choices.kind ?? "", b: b.choices.kind ?? "" },
      });
    }
    return blocks;
  },
  scorer(a, b, ctx) {
    return [
      choiceMatchReason(a, b, "kind", 20, "类型"),
      overlapReason(a, b),
      ...reachReason(a, b, ctx),
    ];
  },
};

// ---------------------------------------------------------------- 人找团体

/** 社团招新、球队、实验室这类：团体发布名额，个人报名 */
const group: SceneConfig = {
  key: "group",
  label: "人找团体",
  vocab: {
    kind: ["社团招新", "球队", "实验室", "志愿活动", "竞赛组队"],
    commitment: ["每周一次", "每周两次", "不限", "短期"],
  },
  freeformFields: ["description", "requirements"],
  filters(a, b) {
    const blocks: Block[] = [];
    if (a.choices.kind !== b.choices.kind) {
      blocks.push({
        code: "H_KIND",
        label: "不是同一类团体",
        detail: { a: a.choices.kind ?? "", b: b.choices.kind ?? "" },
      });
    }
    return blocks;
  },
  scorer(a, b, ctx) {
    return [
      choiceMatchReason(a, b, "kind", 20, "类型"),
      choiceMatchReason(a, b, "commitment", 12, "投入强度"),
      overlapReason(a, b),
      ...reachReason(a, b, ctx),
    ];
  },
};

// ---------------------------------------------------------------- 人找场地

/** 场馆、教室、会议室这类：场地有空闲时段，人想用 */
const venue: SceneConfig = {
  key: "venue",
  label: "人找场地",
  vocab: {
    kind: ["羽毛球", "篮球", "乒乓球", "教室", "会议室", "自习座位"],
    capacity: ["1-2 人", "3-5 人", "6-10 人", "10 人以上"],
  },
  freeformFields: ["description"],
  filters(a, b) {
    const blocks: Block[] = [];
    if (a.choices.kind !== b.choices.kind) {
      blocks.push({
        code: "H_KIND",
        label: "场地类型不同",
        detail: { a: a.choices.kind ?? "", b: b.choices.kind ?? "" },
      });
    }
    return blocks;
  },
  scorer(a, b, ctx) {
    return [
      choiceMatchReason(a, b, "kind", 20, "场地类型"),
      choiceMatchReason(a, b, "capacity", 12, "容量"),
      overlapReason(a, b),
      ...reachReason(a, b, ctx),
    ];
  },
};

export const SCENES: Record<string, SceneConfig> = { pair, group, venue };

export function getScene(key: string): SceneConfig | null {
  return SCENES[key] ?? null;
}

export function listScenes(): Pick<SceneConfig, "key" | "label" | "vocab" | "freeformFields">[] {
  return Object.values(SCENES).map(({ key, label, vocab, freeformFields }) => ({
    key,
    label,
    vocab,
    freeformFields,
  }));
}
