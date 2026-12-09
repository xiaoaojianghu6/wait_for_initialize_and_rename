/**
 * 条目：一条带时间、区域和选项的供需。
 *
 * 场地转让、失物招领、拉人组队，全是同一件事：
 * 「谁、在什么时间、哪个区域、能提供什么或需要什么」。
 *
 * 时间可以是「都行」（不卡时间），也可以是若干块具体时间段（挑几块都行）。
 *
 * 打分只用两类信号：
 * - 选项（种类、投入强度、容量、区域）走规则；「不确定」表示不挑，不加不扣；
 * - 自由文本走语义通道。
 * 详细地点不参与打分，只在对接成功后作为信息展示。
 */

import { isArea, type AreaKey } from "./zones";

export type SceneKey = "pair" | "group" | "venue";

export type Side = "supply" | "demand";

export type ItemState = "open" | "matched" | "handed_off" | "expired";

export const STATE_LABEL: Record<ItemState, string> = {
  open: "进行中",
  matched: "已撮合",
  handed_off: "已交接",
  expired: "已过期",
};

export const SCENE_KEYS: SceneKey[] = ["pair", "group", "venue"];

export function isSceneKey(v: unknown): v is SceneKey {
  return typeof v === "string" && (SCENE_KEYS as string[]).includes(v);
}

/** 一块时间段，ISO 8601 */
export type TimeSlot = { start: string; end: string };

/** 「都行」或者若干块具体时间 */
export type When = { kind: "any" } | { kind: "slots"; slots: TimeSlot[] };

/** 选项里的「不挑」：选了它就不参与这项的加减分 */
export const ANY_CHOICE = "不确定";

export const MAX_SLOTS = 6;

export type Item = {
  id: string;
  scene: SceneKey;
  side: Side;
  /** 时间：都行，或者一块到多块具体时间段 */
  when: When;
  /** 区域选项。null 表示没填，规则分不加不扣 */
  area: AreaKey | null;
  /** 指向地点实体（campus/places.json）。只用于展示和对接后的步行时间 */
  placeId: number | null;
  /** 详细地点，用户自己写的原话。不参与打分 */
  placeName: string;
  /** 选项式字段：受控词表里选的，走规则匹配；kind 允许自己填 */
  choices: Record<string, string>;
  /** 自由文本字段：用户自己写的，走语义通道 */
  freeform: Record<string, string>;
  /** 场景特定的结构化数据。组队供应侧用 peopleMax 表示人数上限 */
  payload: { peopleMax?: number };
  /** 同意随机组队：双方都勾了才可能被系统直接配对 */
  randomOptIn: boolean;
  state: ItemState;
  /** 发布人的信息卡 id */
  owner: string;
  createdAt: string;
};

export type ItemInput = Omit<Item, "id" | "state" | "createdAt">;

const MAX_TEXT = 300;
const MAX_PLACE = 60;

/** 时间：都行 */
export function whenAny(): When {
  return { kind: "any" };
}

/** 时间：一块或多块具体时间段 */
export function whenSlots(slots: TimeSlot[]): When {
  return { kind: "slots", slots };
}

export function isTimeAny(item: { when: When }): boolean {
  return item.when?.kind !== "slots";
}

/** 具体时间段；「都行」返回空数组 */
export function slotsOf(item: { when: When }): TimeSlot[] {
  return item.when?.kind === "slots" ? item.when.slots : [];
}

/** 全部时间段里最早的开始和最晚的结束，用于展示和过期判断 */
export function whenSpan(item: { when: When }): { start: number; end: number } | null {
  const slots = slotsOf(item);
  if (slots.length === 0) return null;
  const starts = slots.map((slot) => new Date(slot.start).getTime());
  const ends = slots.map((slot) => new Date(slot.end).getTime());
  if (starts.some(Number.isNaN) || ends.some(Number.isNaN)) return null;
  return { start: Math.min(...starts), end: Math.max(...ends) };
}

export function validateWhen(when: Partial<When> | undefined): string | null {
  if (!when) return "缺少时间";
  if (when.kind === "any") return null;
  if (when.kind !== "slots") return "时间格式不对";
  const slots = when.slots;
  if (!Array.isArray(slots) || slots.length === 0) return "至少挑一个时间段，或者选「时间都行」";
  if (slots.length > MAX_SLOTS) return `最多挑 ${MAX_SLOTS} 个时间段`;
  for (const slot of slots) {
    const start = new Date(slot?.start ?? "").getTime();
    const end = new Date(slot?.end ?? "").getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return "时间段格式不对";
    if (end <= start) return "结束时间必须晚于开始时间";
  }
  return null;
}

export function validateItem(input: Partial<Item>): string | null {
  if (!isSceneKey(input.scene)) return "场景不对";
  if (input.side !== "supply" && input.side !== "demand") return "方向必须是 supply 或 demand";
  const whenError = validateWhen(input.when);
  if (whenError) return whenError;
  if (!input.owner?.trim()) return "缺少发布人";
  if (input.area != null && !isArea(input.area)) return "区域不对";
  if (input.placeName && input.placeName.length > MAX_PLACE) return `详细地点不超过 ${MAX_PLACE} 字`;
  for (const [k, v] of Object.entries(input.choices ?? {})) {
    if (typeof v !== "string" || v.length > 30) return `选项 ${k} 不对`;
  }
  for (const [k, v] of Object.entries(input.freeform ?? {})) {
    if (typeof v !== "string" || v.length > MAX_TEXT) return `文本 ${k} 不超过 ${MAX_TEXT} 字`;
  }
  const max = input.payload?.peopleMax;
  if (max != null && (!Number.isInteger(max) || max < 1 || max > 20)) return "人数上限是 1 到 20 的整数";
  return null;
}

/** 时间都行的条目不会因为时间过期；具体时间段的，全部结束了才算过期 */
export function isExpired(item: Item, now: Date): boolean {
  const slots = slotsOf(item);
  if (slots.length === 0) return false;
  return slots.every((slot) => new Date(slot.end).getTime() <= now.getTime());
}

/** 时间窗是否有效（未过期且未结束） */
export function isLive(item: Item, now: Date): boolean {
  return item.state === "open" && !isExpired(item, now);
}

/**
 * 实际显示的状态。过期不落库（没人会去改一条没人看的条目），
 * 由时间算出来，所以 open 的条目时间一过就显示「已过期」。
 */
export function effectiveState(item: Item, now: Date): ItemState {
  return item.state === "open" && isExpired(item, now) ? "expired" : item.state;
}

/**
 * 两边的最大重合分钟数。
 * 有一边「时间都行」时返回 null（不卡时间，也算不出重合多少）；
 * 两边都挑了时间段时返回跨所有组合的最大值，不重合为 0。
 */
export function overlapMinutes(a: Item, b: Item): number | null {
  const sa = slotsOf(a);
  const sb = slotsOf(b);
  if (sa.length === 0 || sb.length === 0) return null;
  let best = 0;
  for (const x of sa) {
    for (const y of sb) {
      const start = Math.max(new Date(x.start).getTime(), new Date(y.start).getTime());
      const end = Math.min(new Date(x.end).getTime(), new Date(y.end).getTime());
      if (end > start) best = Math.max(best, Math.floor((end - start) / 60000));
    }
  }
  return best;
}
