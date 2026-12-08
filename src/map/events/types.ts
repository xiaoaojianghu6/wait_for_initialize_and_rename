/**
 * 活动与热帖的形状。抓取（scripts/events/sync.ts）与展示（/api/events、地图）共用。
 *
 * 时间诚实三档（timeKind）：
 * - explicit：正文写了日期和钟点，可以当活动时间用
 * - inferred：只有日期，或只有「今天/明天」这类相对词，靠发布日推算
 * - publish_only：正文没写时间，只有发布时刻——不许编成「未来一周的活动」
 */
import type { TimeKind } from "./locate";

export type EventPlace = { id: number; name: string; lng: number; lat: number };

export type EventItem = {
  id: string;
  source: "hot" | "badminton";
  title: string;
  excerpt: string;
  publisher?: string;
  publishTime: string;
  place: EventPlace | null;
  /** 地点在正文里的原话，方便人核对它到底匹配到了什么 */
  placeText?: string;
  /** 教室号，如 C101、117-118 */
  room?: string;
  timeKind: TimeKind;
  start?: string;
  end?: string;
  /** 时间原话，如「11月8日晚18:30~21:30」 */
  timeText?: string;
  /** 0–1，地点 0.5 + 时间 0.3 + 来源 0.2 */
  confidence: number;
  media?: { type: string; url: string }[];
  likes?: number;
  comments?: number;
};

export type EventsFile = {
  generatedAt: string;
  sources: {
    hot: { ok: boolean; posts: number; error?: string };
    badminton: { ok: boolean; matches: number; error?: string };
  };
  stats: { total: number; placed: number; withTime: number; explicit: number };
  events: EventItem[];
};
