/**
 * 到访规则：同地点同一天只记一次，自然日按 Asia/Shanghai 算。
 *
 * 照原型 model.js 的 visitPlace / localDay。原型用浏览器本地时区，
 * 服务端统一用东八区，保证不同设备看到的是同一个「今天」。
 */

import { ErrorCode, GameError } from "./errors";
import type { Visit } from "./types";

export const VISIT_KIND_MAX = 32;
export const DEFAULT_VISIT_KIND = "demo";

/** 东八区偏移。Asia/Shanghai 自 1991 年起没有夏令时，游戏里按固定偏移算即可 */
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;

/** 某个时刻所属的东八区自然日，YYYY-MM-DD */
export function localDay(at: string | number | Date): string {
  const ms = at instanceof Date ? at.getTime() : typeof at === "string" ? Date.parse(at) : at;
  if (!Number.isFinite(ms)) {
    throw new GameError(ErrorCode.VALIDATION_ERROR, "时间格式无效");
  }
  return new Date(ms + SHANGHAI_OFFSET_MS).toISOString().slice(0, 10);
}

/** 到达方式：非空且不超过 32 字（照原型），缺省为 demo */
export function normalizeVisitKind(kind: unknown): string {
  const value = kind === undefined || kind === null ? DEFAULT_VISIT_KIND : kind;
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > VISIT_KIND_MAX) {
    throw new GameError(ErrorCode.VISIT_KIND_INVALID, "到达方式无效");
  }
  return text;
}

/**
 * 安排一次到访：同地点同一天已有记录就沿用旧记录，否则新建。
 * 返回 created 告诉调用方这次有没有产生新足迹。
 */
export function planVisit(
  visits: readonly Visit[],
  placeId: string,
  at: string,
  kind: string,
): { visit: Visit; created: boolean } {
  const day = localDay(at);
  const existing = visits.find((visit) => visit.placeId === placeId && visit.day === day);
  if (existing) return { visit: existing, created: false };
  return { visit: { placeId, at, day, kind }, created: true };
}
