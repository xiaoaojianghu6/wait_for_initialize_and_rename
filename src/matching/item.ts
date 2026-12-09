/**
 * 条目：一条带时间窗、区域和选项的供需。
 *
 * 场地转让、失物招领、拉人组队，全是同一件事：
 * 「谁、在什么时间、哪个区域、能提供什么或需要什么」。
 *
 * 打分只用两类信号：
 * - 选项（种类、投入强度、容量、区域）走规则；
 * - 自由文本走语义通道。
 * 详细地点不参与打分，只在对接成功后作为信息展示。
 */

import { isArea, type AreaKey } from "./zones";
import type { MatchingSpec } from "./strategy-types";

export type SceneKey = "pair" | "group" | "venue";

export type Side = "supply" | "demand";

export type ItemState = "open" | "matched" | "handed_off" | "expired" | "cancelled";

export const STATE_LABEL: Record<ItemState, string> = {
  open: "进行中",
  matched: "已撮合",
  handed_off: "已交接",
  expired: "已过期",
  cancelled: "已取消",
};

export const SCENE_KEYS: SceneKey[] = ["pair", "group", "venue"];

export function isSceneKey(v: unknown): v is SceneKey {
  return typeof v === "string" && (SCENE_KEYS as string[]).includes(v);
}

export type Item = {
  id: string;
  scene: SceneKey;
  side: Side;
  /** 时间窗，ISO 8601。匹配要求重叠 */
  whenStart: string;
  whenEnd: string;
  /** 区域选项。null 表示没填，规则分不加不扣 */
  area: AreaKey | null;
  /** 指向地点实体（campus/places.json）。只用于展示和对接后的步行时间 */
  placeId: number | null;
  /** 详细地点，用户自己写的原话。不参与打分 */
  placeName: string;
  /** 选项式字段：受控词表里选的，走规则匹配 */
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
  /** 缺失表示旧版数据，由策略适配器读取，不从简介推断能力。 */
  matching?: MatchingSpec;
};

export type ItemInput = Omit<Item, "id" | "state" | "createdAt">;

const MAX_TEXT = 300;
const MAX_PLACE = 60;

export function validateItem(input: Partial<Item>): string | null {
  if (!isSceneKey(input.scene)) return "场景不对";
  if (input.side !== "supply" && input.side !== "demand") return "方向必须是 supply 或 demand";
  if (!input.whenStart || !input.whenEnd) return "缺少时间窗";
  const start = new Date(input.whenStart).getTime();
  const end = new Date(input.whenEnd).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return "时间窗格式不对";
  if (end <= start) return "结束时间必须晚于开始时间";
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

export function isExpired(item: Item, now: Date): boolean {
  const end = new Date(item.whenEnd).getTime();
  return !Number.isFinite(end) || end <= now.getTime();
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

/** 两段时间窗的重合分钟数，不重合为 0 */
export function overlapMinutes(a: Item, b: Item): number {
  const start = Math.max(new Date(a.whenStart).getTime(), new Date(b.whenStart).getTime());
  const end = Math.min(new Date(a.whenEnd).getTime(), new Date(b.whenEnd).getTime());
  if (end <= start) return 0;
  return Math.floor((end - start) / 60000);
}
