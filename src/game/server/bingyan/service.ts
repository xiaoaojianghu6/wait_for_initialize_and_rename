/**
 * 冰岩数据服务：只在这一个地方碰外部接口。
 *
 * 降级原则：没 key、接口挂、超时，都返回同一形状的空数据 + degraded 标记，
 * 前端据此显示“暂时没连上”，而不是整页报错。
 */

import { badmintonMatches, hasKey, hotPosts, profile, scheduleDays } from "@/bingyan/client";
import type { Place } from "../../domain/types";
import { hotViews, matchViews, todaySchedule, type HotView, type LessonView, type MatchView } from "./adapter";

export type BingyanBundle = {
  hasKey: boolean;
  me: { nickname: string; avatar: string | null; major: string | null; campus: string | null } | null;
  today: string;
  day: { date: string; weekday: number; week: number; inTerm: boolean } | null;
  lessons: LessonView[];
  matches: MatchView[];
  posts: HotView[];
  degraded: { schedule: boolean; badminton: boolean; hot: boolean };
};

/** 上海时区的今天，和游戏的 dayKey 保持一致 */
function todayKey(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

export async function loadBingyan(places: Place[]): Promise<BingyanBundle> {
  const today = todayKey();
  const empty: BingyanBundle = {
    hasKey: hasKey(),
    me: null,
    today,
    day: null,
    lessons: [],
    matches: [],
    posts: [],
    degraded: { schedule: true, badminton: true, hot: true },
  };
  if (!empty.hasKey) return empty;

  const [me, schedule, matches, posts] = await Promise.all([
    profile().catch(() => null),
    scheduleDays(today, today).catch(() => null),
    badmintonMatches().catch(() => null),
    hotPosts().catch(() => null),
  ]);

  const parsed = schedule ? todaySchedule(schedule.days ?? [], places, today) : { day: null, lessons: [] as LessonView[] };

  return {
    hasKey: true,
    me: me
      ? { nickname: me.nickname, avatar: me.avatar ?? null, major: me.major ?? null, campus: me.campus ?? null }
      : null,
    today,
    day: parsed.day,
    lessons: parsed.lessons,
    matches: matches ? matchViews(matches.matches ?? [], places) : [],
    posts: posts ? hotViews(posts.items ?? [], places) : [],
    degraded: {
      schedule: !schedule,
      badminton: !matches,
      hot: !posts,
    },
  };
}
