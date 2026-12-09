/**
 * 一条活动现在是什么状态。地图上用同一种形状、三种填充表达，
 * 让人一眼看出「现在正发生」「三天内」「已经结束」。
 *
 * 只有 publish_only（正文没写时间）的一律 unknown：不能拿发布时刻冒充活动时间。
 */
import type { EventItem } from "./types";

export type EventStatus = "live" | "soon" | "later" | "done" | "unknown";

const DAY = 86400_000;

export function eventStatus(event: EventItem, now: number = Date.now()): EventStatus {
  if (event.timeKind === "publish_only") return "unknown";
  const start = event.start ? new Date(event.start).getTime() : NaN;
  const end = event.end ? new Date(event.end).getTime() : NaN;
  if (Number.isNaN(start)) return "unknown";
  // 没写结束时间就按 2 小时算：否则「7月1日起停业」这种会一直显示成正在发生
  const stop = Number.isNaN(end) ? start + 2 * 3600_000 : end;
  if (now >= start && now <= stop) return "live";
  if (now > stop) return "done";
  const gap = start - now;
  if (gap <= 0) return "live";
  if (gap <= 3 * DAY) return "soon";
  return "later";
}

/** 排序用：正在发生的排最前，然后是最近要开始的，已结束的垫底 */
export function statusRank(status: EventStatus): number {
  switch (status) {
    case "live":
      return 0;
    case "soon":
      return 1;
    case "later":
      return 2;
    case "unknown":
      return 3;
    case "done":
      return 4;
  }
}

/** 「14:30–16:30」「11-08 18:30」这类给人看的时间 */
export function formatEventTime(event: EventItem): string {
  const fmt = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  if (event.start && event.end) {
    // 同一天只写一次日期；跨天写全，别出现「10:30–2:30」这种看不懂的
    const a = new Date(event.start);
    const b = new Date(event.end);
    const sameDay = a.toDateString() === b.toDateString();
    const p = (n: number) => String(n).padStart(2, "0");
    if (sameDay) return `${fmt(event.start)}–${p(b.getHours())}:${p(b.getMinutes())}`;
    return `${fmt(event.start)}–${fmt(event.end)}`;
  }
  if (event.start) return fmt(event.start);
  return event.timeText ?? "";
}

/** 时间有多可信：写成中文摆到卡片上，别让人以为都是官方报名时间 */
export const TIME_KIND_LABEL: Record<EventItem["timeKind"], string> = {
  explicit: "正文写的时间",
  inferred: "按发布日推算",
  publish_only: "只有发布时间",
};
