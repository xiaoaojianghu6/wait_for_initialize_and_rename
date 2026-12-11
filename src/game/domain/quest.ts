/**
 * 委托规则：定义、状态机、进度推进、对外视图。
 *
 * 照原型 model.js 的 questSteps / getQuest / acceptQuest / claimQuest / advanceQuests，
 * 以及 quests.js 的文案和展示规则。委托定义里的地点用名称，运行时解析成地点 id；
 * 解析不到的委托整条隐藏，不报错。
 */

import { ErrorCode, GameError } from "./errors";
import type { StampArt } from "./place";

export type QuestStepType = "visit" | "guess" | "publish";

export type QuestStepDef = {
  type: QuestStepType;
  /** 步骤地点的名称，运行时解析成 id */
  placeName: string;
  label: string;
  /** 谜底揭晓前不显示原文（谜题的第二步） */
  concealed?: boolean;
};

export type QuestDef = {
  id: string;
  name: string;
  kind: string;
  reward: string;
  art: StampArt;
  intro: string;
  steps: readonly QuestStepDef[];
  /** 谜题线索，只有正在猜的时候才给前端 */
  clue?: string;
  /** 猜选项的地点名称 */
  guessPlaceNames?: readonly string[];
  wrongHint?: string;
};

/** 三张委托，照原型 quests.js */
export const QUEST_DEFS: readonly QuestDef[] = [
  {
    id: "starter",
    name: "新生报到集章",
    kind: "路线集章",
    reward: "初来喻园章",
    art: "southgate",
    intro: "从南大门出发，到图书馆认路，再去中心操场收下最后一枚报到印。",
    steps: [
      { type: "visit", placeName: "南大门", label: "在南大门盖入校印" },
      { type: "visit", placeName: "主校区图书馆", label: "在主校区图书馆盖书页印" },
      { type: "visit", placeName: "中心操场", label: "在中心操场盖跑鞋印" },
    ],
  },
  {
    id: "riddle",
    name: "湖畔谜邮",
    kind: "地标解谜",
    reward: "水纹邮戳",
    art: "lake",
    intro: "有封信没写收件地址。读一读信背面的谜语，替寄信人找到校园里的投递点。",
    clue: "我借喻家山的姓，把晚霞收在水面。寄信人说，风一来，我就把天空折成一圈一圈。",
    guessPlaceNames: ["青年园", "中心操场", "喻家湖"],
    wrongHint: "再读读看：收信的地方能映出天空，名字里也藏着线索。",
    steps: [
      { type: "guess", placeName: "喻家湖", label: "猜出明信片上的地点" },
      { type: "visit", placeName: "喻家湖", label: "到喻家湖投递明信片", concealed: true },
    ],
  },
  {
    id: "observer",
    name: "树下采风",
    kind: "观察手记",
    reward: "林下手记章",
    art: "park",
    intro: "去青年园找一个愿意停一会儿的角落。记下树影、声音，或今天在那里发生的小事。",
    steps: [
      { type: "visit", placeName: "青年园", label: "到青年园选个观察点" },
      { type: "publish", placeName: "青年园", label: "在青年园发布一篇观察手记" },
    ],
  },
];

export type PlaceRef = { id: string; name: string };

export type ResolvedQuestStep = {
  type: QuestStepType;
  placeId: string;
  placeName: string;
  label: string;
  concealed: boolean;
};

export type ResolvedQuest = {
  def: QuestDef;
  steps: readonly ResolvedQuestStep[];
  /** 猜选项；不是谜题就是空数组 */
  guessOptions: readonly PlaceRef[];
};

/**
 * 把委托定义里的地点名称解析成地点。
 *
 * 步骤地点或猜选项里只要有一个解析不到，这条委托就不出现在任何地方，
 * 也不参与进度推进（照需求：找不到就把该委托隐藏，不要崩）。
 */
export function resolveQuests(lookup: (name: string) => PlaceRef | null): ResolvedQuest[] {
  const resolved: ResolvedQuest[] = [];
  for (const def of QUEST_DEFS) {
    const steps: ResolvedQuestStep[] = [];
    for (const step of def.steps) {
      const place = lookup(step.placeName);
      if (!place) break;
      steps.push({
        type: step.type,
        placeId: place.id,
        placeName: place.name,
        label: step.label,
        concealed: step.concealed === true,
      });
    }
    if (steps.length !== def.steps.length) continue;

    const guessOptions: PlaceRef[] = [];
    for (const name of def.guessPlaceNames ?? []) {
      const place = lookup(name);
      if (!place) break;
      guessOptions.push(place);
    }
    if (guessOptions.length !== (def.guessPlaceNames?.length ?? 0)) continue;

    resolved.push({ def, steps, guessOptions });
  }
  return resolved;
}

export function findQuest(quests: readonly ResolvedQuest[], questId: string): ResolvedQuest {
  const quest = quests.find((item) => item.def.id === questId);
  if (!quest) {
    throw new GameError(ErrorCode.QUEST_NOT_FOUND, "找不到这个任务", 404);
  }
  return quest;
}

/* ------------------------------------------------------------------ */
/* 状态机：available → active → ready → claimed                         */
/* ------------------------------------------------------------------ */

/** 进度：undefined 没接取；数字是已完成的步数；claimed 是已领章 */
export type QuestProgress = number | "claimed";
export type QuestProgressMap = Readonly<Record<string, QuestProgress | undefined>>;
export type QuestPhase = "available" | "active" | "ready" | "claimed";
export type QuestState = { phase: QuestPhase; step: number; total: number };

export function questState(progress: QuestProgress | undefined, total: number): QuestState {
  if (progress === undefined) return { phase: "available", step: 0, total };
  if (progress === "claimed") return { phase: "claimed", step: total, total };
  if (progress >= total) return { phase: "ready", step: total, total };
  return { phase: "active", step: progress, total };
}

/** 只有待接取的委托能接，接取后进度从 0 开始 */
export function acceptQuest(progress: QuestProgress | undefined, total: number): number {
  if (questState(progress, total).phase !== "available") {
    throw new GameError(ErrorCode.QUEST_ALREADY_ACCEPTED, "这个委托已经接过了", 409);
  }
  return 0;
}

/** 只有待领章的委托能领，纪念章只能领一次 */
export function claimQuest(progress: QuestProgress | undefined, total: number): "claimed" {
  const phase = questState(progress, total).phase;
  if (phase === "claimed") {
    throw new GameError(ErrorCode.QUEST_ALREADY_CLAIMED, "这枚纪念章已经领过了", 409);
  }
  if (phase !== "ready") {
    throw new GameError(ErrorCode.QUEST_NOT_READY, "委托还没完成，不能领章", 409);
  }
  return "claimed";
}

/**
 * 用一次事件推进所有委托：只有「已接取、还没领章」的委托会前进，
 * 而且当前步骤的类型和地点都对得上才前进，一次事件只走一步。
 */
export function advanceQuests(
  progress: QuestProgressMap,
  quests: readonly ResolvedQuest[],
  event: QuestStepType,
  placeId: string,
): { progress: Record<string, QuestProgress | undefined>; advanced: string[] } {
  const next: Record<string, QuestProgress | undefined> = { ...progress };
  const advanced: string[] = [];
  for (const quest of quests) {
    const id = quest.def.id;
    const current = progress[id];
    if (typeof current !== "number") continue;
    const step = quest.steps[current];
    if (step && step.type === event && step.placeId === placeId) {
      next[id] = current + 1;
      advanced.push(id);
    }
  }
  return { progress: next, advanced };
}

/** 猜地点：当前步骤不是猜地点就拒绝，猜错不推进 */
export function answerGuess(
  quest: ResolvedQuest,
  progress: QuestProgress | undefined,
  guessPlaceId: string,
): { correct: boolean; progress: Record<string, QuestProgress | undefined> } {
  const state = questState(progress, quest.steps.length);
  const step = quest.steps[state.step];
  if (state.phase !== "active" || !step || step.type !== "guess") {
    throw new GameError(ErrorCode.QUEST_STEP_MISMATCH, "现在不需要猜地点", 409);
  }
  const result = advanceQuests({ [quest.def.id]: progress }, [quest], "guess", guessPlaceId);
  return { correct: result.advanced.length > 0, progress: result.progress };
}

/** 猜中后的提示：「猜中了，下一站是喻家湖！」 */
export function correctHint(quest: ResolvedQuest): string {
  const guessIndex = quest.steps.findIndex((step) => step.type === "guess");
  const next = quest.steps[guessIndex + 1] ?? quest.steps[guessIndex];
  return `猜中了，下一站是${next ? next.placeName : "终点"}！`;
}

/* ------------------------------------------------------------------ */
/* 对外视图：给前端直接用的形状，谜底不外泄                              */
/* ------------------------------------------------------------------ */

export const QUEST_PHASE_LABELS: Readonly<Record<QuestPhase, string>> = {
  available: "待接取",
  active: "进行中",
  ready: "待领章",
  claimed: "已收藏",
};

export const CONCEALED_STEP_LABEL = "前往解出的地点投递";
export const CLAIM_HINT = "已盖章！在「我的」里也能翻看。";
export const CLAIMED_TRACKER_TEXT = "已收入我的纪念章";
export const BOARD_TRACKER_DONE = "三枚校园纪念章已集齐";
export const BOARD_TRACKER_IDLE = "挑一张委托，去校园里找线索。";

export type QuestStepView = {
  type: QuestStepType;
  /** 猜地点这一步不告诉前端答案 */
  placeId: string | null;
  placeName: string | null;
  label: string;
  done: boolean;
  current: boolean;
  concealed: boolean;
};

export type QuestNextAction = "accept" | "guess" | "visit" | "publish" | "claim";

export type QuestNext = {
  action: QuestNextAction;
  placeId: string | null;
  /** 按钮文案：猜地点时由前端自己出选项 */
  label: string | null;
};

export type QuestView = {
  id: string;
  name: string;
  kind: string;
  reward: string;
  art: StampArt;
  intro: string;
  phase: QuestPhase;
  phaseLabel: string;
  step: number;
  total: number;
  steps: QuestStepView[];
  /** 正在猜的时候才有线索、选项和错误提示 */
  clue: string | null;
  guessOptions: PlaceRef[];
  wrongHint: string | null;
  next: QuestNext | null;
  trackerText: string;
};

function shortPlaceName(name: string): string {
  return name.replace("主校区", "");
}

export function questView(quest: ResolvedQuest, progress: QuestProgress | undefined): QuestView {
  const { def, steps, guessOptions } = quest;
  const state = questState(progress, steps.length);
  const solving = state.phase === "active" && steps[state.step]?.type === "guess";

  const stepViews: QuestStepView[] = steps.map((step, index) => {
    const concealed = step.concealed && state.step === 0;
    const isGuess = step.type === "guess";
    return {
      type: step.type,
      placeId: isGuess ? null : step.placeId,
      placeName: isGuess ? null : step.placeName,
      label: concealed ? CONCEALED_STEP_LABEL : step.label,
      done: state.phase === "claimed" || index < state.step,
      current: state.phase === "active" && index === state.step,
      concealed,
    };
  });

  let next: QuestNext | null = null;
  if (state.phase === "available") {
    next = { action: "accept", placeId: null, label: "接下委托" };
  } else if (state.phase === "ready") {
    next = { action: "claim", placeId: null, label: "领取纪念章" };
  } else if (state.phase === "active") {
    const step = steps[state.step];
    if (step.type === "guess") {
      next = { action: "guess", placeId: null, label: null };
    } else if (step.type === "publish") {
      next = { action: "publish", placeId: step.placeId, label: "写观察手记" };
    } else {
      next = { action: "visit", placeId: step.placeId, label: `在地图上找${shortPlaceName(step.placeName)}` };
    }
  }

  let trackerText: string;
  if (state.phase === "claimed") {
    trackerText = CLAIMED_TRACKER_TEXT;
  } else if (state.phase === "ready") {
    trackerText = `${def.name} · 回委托板领章`;
  } else {
    trackerText = `${steps[state.step].label}（${state.step}/${state.total}）`;
  }

  return {
    id: def.id,
    name: def.name,
    kind: def.kind,
    reward: def.reward,
    art: def.art,
    intro: def.intro,
    phase: state.phase,
    phaseLabel: QUEST_PHASE_LABELS[state.phase],
    step: state.step,
    total: state.total,
    steps: stepViews,
    clue: solving ? (def.clue ?? null) : null,
    guessOptions: solving ? [...guessOptions] : [],
    wrongHint: solving ? (def.wrongHint ?? null) : null,
    next,
    trackerText,
  };
}

export type QuestLink = { id: string; name: string; phase: QuestPhase; phaseLabel: string };

/**
 * 某个地点上挂着哪些委托（照原型的 atPlace）：
 * 待领章看最后一步，进行中看当前步，待接取看第一步，已领章不再出现。
 * 正在猜的谜题步不关联地点，免得泄露谜底。
 */
export function questLinksAtPlace(
  quests: readonly ResolvedQuest[],
  progress: QuestProgressMap,
  placeId: string,
): QuestLink[] {
  const links: QuestLink[] = [];
  for (const quest of quests) {
    const { def, steps } = quest;
    const state = questState(progress[def.id], steps.length);
    let target: ResolvedQuestStep | null = null;
    if (state.phase === "ready") target = steps[steps.length - 1];
    else if (state.phase === "active") target = steps[state.step];
    else if (state.phase === "available") target = steps[0];
    if (target && target.type !== "guess" && target.placeId === placeId) {
      links.push({ id: def.id, name: def.name, phase: state.phase, phaseLabel: QUEST_PHASE_LABELS[state.phase] });
    }
  }
  return links;
}

/** 追踪哪张委托：优先指定的那张，其次第一张待领章，再次第一张进行中 */
export function trackedQuestId(views: readonly QuestView[], preferred?: string | null): string | null {
  const order = [...new Set([preferred ?? "", ...views.map((view) => view.id)])];
  const byId = new Map(views.map((view) => [view.id, view]));
  const phases = order.map((id) => byId.get(id)?.phase);
  const readyIndex = phases.indexOf("ready");
  if (readyIndex >= 0) return order[readyIndex];
  const activeIndex = phases.indexOf("active");
  return activeIndex >= 0 ? order[activeIndex] : null;
}

/** 委托板顶部的一句话 */
export function boardTrackerText(views: readonly QuestView[], trackedId: string | null): string {
  const tracked = trackedId ? views.find((view) => view.id === trackedId) : null;
  if (tracked) return tracked.trackerText;
  return views.length > 0 && views.every((view) => view.phase === "claimed") ? BOARD_TRACKER_DONE : BOARD_TRACKER_IDLE;
}
