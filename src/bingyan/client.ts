/**
 * 冰岩开放平台客户端（天时层）。
 *
 * 只读数据：课表、羽球场次、热点。不重做 HUSToday 已有的功能。
 * 接口事实核实于 2026-12-07，base https://open-api.bingyan.net/v1。
 *
 * 没配 BINGYAN_API_KEY 时所有方法返回 null，不抛异常——
 * 官方接口是加分项，不是产品能跑的前提。
 */
import "server-only";

const BASE = "https://open-api.bingyan.net/v1";

/** 平台限频按账号算、HTTP 与 MCP 合并，所以必须缓存，不能每次请求都打接口 */
const CACHE = new Map<string, { at: number; value: unknown }>();
const TTL_MS = 5 * 60 * 1000;

/** 带失败原因的返回：错误信息来自冰岩自己的错误体，直接可以展示给用户 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

async function getResult<T>(path: string): Promise<ApiResult<T>> {
  const key = process.env.BINGYAN_API_KEY;
  if (!key) return { ok: false, error: { code: "no_key", message: "还没配冰岩 key" } };

  const now = Date.now();
  const hit = CACHE.get(path);
  if (hit && now - hit.at < TTL_MS) return hit.value as ApiResult<T>;

  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const message =
        (parsed as { error?: { message?: string } } | null)?.error?.message ??
        (res.status === 404 ? "接口没有找到" : res.status === 503 ? "背后的校园服务暂时不可用" : `冰岩接口返回 ${res.status}`);
      return { ok: false, error: { code: String(res.status), message } };
    }
    const value: ApiResult<T> = { ok: true, data: parsed as T };
    CACHE.set(path, { at: now, value });
    return value;
  } catch {
    return { ok: false, error: { code: "network", message: "连不上冰岩，稍后再试" } };
  }
}

async function get<T>(path: string): Promise<T | null> {
  const key = process.env.BINGYAN_API_KEY;
  if (!key) return null;

  const now = Date.now();
  const hit = CACHE.get(path);
  if (hit && now - hit.at < TTL_MS) return hit.value as T;

  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      // 限频时按 Retry-After 等，不硬重试
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const value = (await res.json()) as T;
    CACHE.set(path, { at: now, value });
    return value;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 课表

export type Lesson = {
  course: string;
  start_period: number;
  end_period: number;
  start_time?: string;
  end_time?: string;
  teacher?: string;
  /** 上课地点。没有单独的楼栋/教室字段，就是一个字符串 */
  location?: string;
};

export type ScheduleDay = {
  date: string;
  weekday: number;
  in_term: boolean;
  week: number;
  lessons: Lesson[];
  events: { name: string; content?: string; start_time?: string; end_time?: string }[];
};

/** 带原因的课表：没同步课表时冰岩会返回 404 和一句可展示的说明 */
export function scheduleDaysResult(from?: string, to?: string): Promise<ApiResult<{ days: ScheduleDay[] }>> {
  const q = new URLSearchParams();
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  const qs = q.toString();
  return getResult(`/schedule/days${qs ? `?${qs}` : ""}`);
}

export function badmintonMatchesResult(page = 1, pageSize = 20): Promise<ApiResult<{ matches: BadmintonMatch[]; has_more: boolean; note?: string }>> {
  return getResult(`/badminton/matches?page=${page}&page_size=${pageSize}`);
}

export function hotPostsResult(page = 1, pageSize = 20): Promise<ApiResult<{ items: HotPost[]; has_more: boolean }>> {
  return getResult(`/hot/posts?page=${page}&page_size=${pageSize}`);
}

/** 每日课表。不传日期只看今天，一次最多 200 天 */
export function scheduleDays(from?: string, to?: string): Promise<{ days: ScheduleDay[] } | null> {
  const q = new URLSearchParams();
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  const qs = q.toString();
  return get(`/schedule/days${qs ? `?${qs}` : ""}`);
}

// ---------------------------------------------------------------- 羽球

export type BadmintonMatch = {
  id: number;
  title: string;
  description?: string;
  /** 场地 */
  location: string;
  start: string;
  end: string;
  male_slots: number;
  female_slots: number;
  least_level: number;
  highest_level: number;
  organiser: { nickname: string; gender: string; level: number };
  participants: { nickname: string; gender: string; level: number }[];
};

/**
 * 可报名的场次。接口只返回「用户所属性别仍有空位的活动」，
 * 所以列表是平台过滤过的，我们无法解释为什么某个场次没出现。
 */
export function badmintonMatches(page = 1, pageSize = 20) {
  return get<{ matches: BadmintonMatch[]; has_more: boolean; note?: string }>(
    `/badminton/matches?page=${page}&page_size=${pageSize}`,
  );
}

// ---------------------------------------------------------------- 热点

export type HotPost = {
  id: string;
  title: string;
  content: string;
  media: { type: string; url: string }[];
  publisher: { id: string; nickname: string; avatar?: string };
  like_count: number;
  comment_count: number;
  publish_time: string;
};

/** 热点动态。没有地点字段也没有活动时间字段，只有发布时刻 */
export function hotPosts(page = 1, pageSize = 20) {
  return get<{ items: HotPost[]; has_more: boolean }>(
    `/hot/posts?page=${page}&page_size=${pageSize}`,
  );
}

// ---------------------------------------------------------------- 身份

/** 只有昵称、头像、自填专业、校区。没有学号、没有性别 */
export function profile() {
  return get<{ nickname: string; avatar?: string; major?: string; campus?: string }>("/me");
}

export function hasKey(): boolean {
  return Boolean(process.env.BINGYAN_API_KEY);
}
