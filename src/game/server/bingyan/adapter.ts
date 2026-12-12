/**
 * 冰岩数据 → 游戏视图 的纯映射（不碰网络，方便单测）。
 *
 * 三个约定：
 * 1. 冰岩只读，不重做 HUSToday 的功能；这里只挑“和地点有关”的部分。
 * 2. 地点匹配一律走地点名，匹配不到就保留原文，前端照样能显示，只是不落在地图上。
 * 3. 任何字段缺失都降级成空值，不让外部数据把首屏打挂。
 */

import type { Place } from "../../domain/types";

/** 教室串里的别名：冰岩课表用的是“东九教学楼 C101”，地图上的地点叫“东九楼” */
const ALIASES: Readonly<Record<string, string[]>> = {
  东九楼: ["东九教学楼", "东九教学楼C", "东九楼C"],
  西十二楼: ["西十二楼N", "西十二教学楼"],
  主校区图书馆: ["图书馆", "逸夫图书馆"],
  光谷体育馆: ["光谷体育馆", "体育馆"],
  中心操场: ["中心操场", "操场"],
  喻家山: ["喻家山", "微波站"],
};

const norm = (value: string): string => value.replace(/[\s·,，。;；:：()（）\-—_/\\]/g, "").toLowerCase();

/** 把一个地名/教室串对到地点；优先最长的名字，避免“东九楼”被“东九”抢走 */
export function matchPlace(location: string | null | undefined, places: Place[]): Place | null {
  if (!location) return null;
  const hay = norm(location);
  if (!hay) return null;

  const candidates: { name: string; place: Place }[] = [];
  for (const place of places) {
    candidates.push({ name: place.name, place });
    for (const alias of ALIASES[place.name] ?? []) candidates.push({ name: alias, place });
  }
  candidates.sort((a, b) => norm(b.name).length - norm(a.name).length);

  for (const { name, place } of candidates) {
    const key = norm(name);
    if (key && hay.includes(key)) return place;
  }
  return null;
}

export type LessonView = {
  course: string;
  startPeriod: number;
  endPeriod: number;
  startTime: string | null;
  endTime: string | null;
  teacher: string | null;
  location: string | null;
  placeId: string | null;
  placeName: string | null;
};

export type ScheduleSource = {
  date: string;
  weekday: number;
  week: number;
  in_term: boolean;
  lessons: {
    course: string;
    start_period: number;
    end_period: number;
    start_time?: string;
    end_time?: string;
    teacher?: string;
    location?: string;
  }[];
  events: { name: string; content?: string; start_time?: string; end_time?: string }[];
};

export function todaySchedule(days: ScheduleSource[], places: Place[], today: string) {
  const day = days.find((item) => item.date === today) ?? days[0] ?? null;
  if (!day) return { day: null, lessons: [] as LessonView[] };
  const lessons = (day.lessons ?? [])
    .map((lesson) => {
      const place = matchPlace(lesson.location, places);
      return {
        course: lesson.course,
        startPeriod: lesson.start_period,
        endPeriod: lesson.end_period,
        startTime: lesson.start_time ?? null,
        endTime: lesson.end_time ?? null,
        teacher: lesson.teacher ?? null,
        location: lesson.location ?? null,
        placeId: place?.id ?? null,
        placeName: place?.name ?? null,
      };
    })
    .sort((a, b) => a.startPeriod - b.startPeriod);
  return { day: { date: day.date, weekday: day.weekday, week: day.week, inTerm: day.in_term }, lessons };
}

export type MatchView = {
  id: number;
  title: string;
  location: string;
  placeId: string | null;
  placeName: string | null;
  start: string;
  end: string;
  slots: number;
  level: [number, number];
  organiser: string;
  joined: number;
};

export type MatchSource = {
  id: number;
  title: string;
  location: string;
  start: string;
  end: string;
  male_slots: number;
  female_slots: number;
  least_level: number;
  highest_level: number;
  organiser: { nickname: string };
  participants: unknown[];
};

export function matchViews(matches: MatchSource[], places: Place[]): MatchView[] {
  return matches.map((match) => {
    const place = matchPlace(match.location, places);
    return {
      id: match.id,
      title: match.title,
      location: match.location,
      placeId: place?.id ?? null,
      placeName: place?.name ?? null,
      start: match.start,
      end: match.end,
      slots: (match.male_slots ?? 0) + (match.female_slots ?? 0),
      level: [match.least_level ?? 0, match.highest_level ?? 0],
      organiser: match.organiser?.nickname ?? "",
      joined: match.participants?.length ?? 0,
    };
  });
}

export type HotView = {
  id: string;
  title: string;
  excerpt: string;
  likes: number;
  comments: number;
  publishedAt: string;
  placeId: string | null;
  placeName: string | null;
};

export type HotSource = {
  id: string;
  title: string;
  content: string;
  like_count: number;
  comment_count: number;
  publish_time: string;
};

const strip = (html: string): string =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** 热点没有地点字段，只能在正文里找地点名；找不到就不挂地点 */
export function hotViews(posts: HotSource[], places: Place[]): HotView[] {
  return posts.map((post) => {
    const text = `${post.title} ${strip(post.content)}`.slice(0, 300);
    const place = matchPlace(text, places);
    return {
      id: post.id,
      title: post.title,
      excerpt: strip(post.content).slice(0, 90),
      likes: post.like_count ?? 0,
      comments: post.comment_count ?? 0,
      publishedAt: post.publish_time,
      placeId: place?.id ?? null,
      placeName: place?.name ?? null,
    };
  });
}
