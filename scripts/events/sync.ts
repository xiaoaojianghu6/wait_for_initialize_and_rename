/**
 * 把冰岩的活动数据抓下来，落成一个可以离线展示的 campus/events.json。
 *
 * 两路来源：
 * - 羽球（`/v1/badminton/matches`）：场景自带 location 与 start/end，最可靠
 * - 热点（`/v1/hot/posts`）：只有标题正文和发布时刻，靠 src/map/events/locate.ts 的
 *   词典最长匹配 + 教室号规则找地点，时间分 explicit / inferred / publish_only 三档
 *
 * 抓下来的原始帖子缓存在 campus/raw/hot.json（不进 git），
 * 之后 `--offline` 重建只用缓存，不碰网络也不消耗平台限频。
 *
 * 用法：
 *   pnpm events:sync            抓最新一版
 *   pnpm events:sync --offline  只用本地缓存重建
 *   pnpm events:sync --pages 5  抓 5 页热点（默认 3 页）
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildGazetteer, locate, normalizeSurface } from "../../src/map/events/locate";
import type { EventItem, EventsFile } from "../../src/map/events/types";
import type { Place } from "../../src/map/places/search";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PLACES = join(root, "campus/places.json");
const EVENTS = join(root, "campus/events.json");
const GAZETTEER = join(root, "campus/gazetteer.json");
const RAW_DIR = join(root, "campus/raw");
const RAW_HOT = join(RAW_DIR, "hot.json");

/** 「像活动的帖子」的线索词：命中才允许把地点落到地图上 */
const EVENT_HINT = /活动|讲座|报告|沙龙|招新|报名|比赛|竞赛|培训|演出|晚会|开放日|开馆|展览|集市|义卖|分享会|见面会|训练营|等你|欢迎参加|举办|举行|时间[：:]|地点[：:]/;

const BASE = "https://open-api.bingyan.net/v1";

type RawPost = {
  id: string;
  title: string;
  content: string;
  media?: { type: string; url: string }[];
  publisher?: { id: string; nickname: string };
  like_count?: number;
  comment_count?: number;
  publish_time: string;
};

type RawMatch = {
  id: number;
  title: string;
  description?: string;
  location: string;
  start: string;
  end: string;
  organiser?: { nickname: string };
  participants?: unknown[];
};

/** .env.local 里的 key：Next 会自己读，node 脚本不会 */
function loadKey(): string | undefined {
  if (process.env.BINGYAN_API_KEY) return process.env.BINGYAN_API_KEY;
  for (const name of [".env.local", ".env"]) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      const m = /^BINGYAN_API_KEY\s*=\s*(.+)$/.exec(line.trim());
      if (m) return m[1].replace(/^["']|["']$/g, "").trim();
    }
  }
  return undefined;
}

async function get<T>(path: string, key: string): Promise<{ value: T | null; error?: string }> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { value: null, error: `${res.status} ${text.slice(0, 120)}` };
    }
    return { value: (await res.json()) as T };
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function fmt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function main() {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const pagesArg = args.indexOf("--pages");
  const pages = pagesArg >= 0 ? Math.max(1, Number(args[pagesArg + 1]) || 3) : 3;

  const places = JSON.parse(readFileSync(PLACES, "utf8")) as Place[];
  const gaz = buildGazetteer(places);
  mkdirSync(dirname(GAZETTEER), { recursive: true });
  writeFileSync(
    GAZETTEER,
    JSON.stringify(
      gaz.entries.map((e) => ({ surface: e.surface, name: e.name, placeId: e.placeId, category: e.category })),
      null,
      0,
    ) + "\n",
  );

  const key = loadKey();
  const sources = {
    hot: { ok: false, posts: 0, error: undefined as string | undefined },
    badminton: { ok: false, matches: 0, error: undefined as string | undefined },
  };

  // ---- 热点：优先读缓存，缺了再抓
  let posts: RawPost[] = [];
  mkdirSync(RAW_DIR, { recursive: true });
  if (existsSync(RAW_HOT)) {
    try {
      posts = JSON.parse(readFileSync(RAW_HOT, "utf8")) as RawPost[];
    } catch {
      posts = [];
    }
  }

  if (!offline) {
    if (!key) {
      sources.hot.error = "没有 BINGYAN_API_KEY";
    } else {
      const fresh: RawPost[] = [];
      for (let page = 1; page <= pages; page++) {
        const { value, error } = await get<{ items: RawPost[]; has_more: boolean }>(
          `/hot/posts?page=${page}&page_size=20`,
          key,
        );
        if (error) {
          sources.hot.error = error;
          break;
        }
        fresh.push(...(value?.items ?? []));
        if (!value?.has_more) break;
        await sleep(300); // 平台限频按账号算，一页一停
      }
      if (fresh.length) {
        // 和缓存合并去重，保留最近的 300 条
        const seen = new Map<string, RawPost>();
        for (const p of [...fresh, ...posts]) if (!seen.has(p.id)) seen.set(p.id, p);
        posts = [...seen.values()]
          .sort((a, b) => (a.publish_time < b.publish_time ? 1 : -1))
          .slice(0, 300);
        writeFileSync(RAW_HOT, JSON.stringify(posts, null, 0) + "\n");
        sources.hot.ok = true;
      }
    }
  } else {
    sources.hot.ok = posts.length > 0;
    if (!posts.length) sources.hot.error = "本地没有缓存，先跑一次不带 --offline 的 events:sync";
  }
  sources.hot.posts = posts.length;

  // ---- 羽球：带地点带时间，但上游常常 503，失败就降级
  const matches: RawMatch[] = [];
  if (!offline && key) {
    for (let page = 1; page <= 3; page++) {
      const { value, error } = await get<{ matches: RawMatch[]; has_more: boolean }>(
        `/badminton/matches?page=${page}&page_size=20`,
        key,
      );
      if (error) {
        sources.badminton.error = error;
        break;
      }
      matches.push(...(value?.matches ?? []));
      if (!value?.has_more) break;
      await sleep(300);
    }
    sources.badminton.ok = sources.badminton.error === undefined;
  }
  sources.badminton.matches = matches.length;

  // ---- 组装事件
  const events: EventItem[] = [];

  for (const p of posts) {
    const text = `${p.title}\n${p.content}`;
    const r = locate(text, p.publish_time, gaz, 0.7);
    // 演示阶段宁可多落几条：只要词表能对上地点就上图，像活动的帖子再加一点把握度。
    // （早先只允许「像活动」的帖子落地点，结果 60 条只剩 7 条，地图上几乎没东西。）
    const eventLike = EVENT_HINT.test(text);
    const conf = eventLike ? r.confidence : Math.min(r.confidence, 0.55);
    events.push({
      id: `hot:${p.id}`,
      source: "hot",
      title: p.title,
      excerpt: p.content.replace(/\s+/g, " ").slice(0, 160),
      publisher: p.publisher?.nickname,
      publishTime: p.publish_time,
      place: r.place
        ? { id: r.place.placeId, name: r.place.name, lng: r.place.lng, lat: r.place.lat }
        : null,
      room: r.room,
      placeText: r.hits[0]?.surface,
      timeKind: r.time.kind,
      start: r.time.start,
      end: r.time.end,
      timeText: r.time.text,
      confidence: conf,
      media: p.media?.filter((m) => m.type !== "video").slice(0, 1),
      likes: p.like_count ?? 0,
      comments: p.comment_count ?? 0,
    });
  }

  for (const m of matches) {
    const locationSurface = normalizeSurface(m.location ?? "");
    const hit = gaz.bySurface.get(locationSurface) ?? null;
    events.push({
      id: `badminton:${m.id}`,
      source: "badminton",
      title: m.title,
      excerpt: (m.description ?? "").replace(/\s+/g, " ").slice(0, 160),
      publisher: m.organiser?.nickname,
      publishTime: m.start,
      place: hit ? { id: hit.placeId, name: hit.name, lng: hit.lng, lat: hit.lat } : null,
      placeText: m.location,
      timeKind: "explicit",
      start: m.start,
      end: m.end,
      timeText: `${fmt(m.start)}–${fmt(m.end)}`,
      confidence: hit ? 1 : 0.6,
    });
  }

  events.sort((a, b) => {
    const ka = a.start ?? a.publishTime;
    const kb = b.start ?? b.publishTime;
    return ka < kb ? 1 : -1;
  });

  const placed = events.filter((e) => e.place).length;
  const file: EventsFile = {
    generatedAt: new Date().toISOString(),
    sources,
    stats: {
      total: events.length,
      placed,
      withTime: events.filter((e) => e.timeKind !== "publish_only").length,
      explicit: events.filter((e) => e.timeKind === "explicit").length,
    },
    events,
  };
  writeFileSync(EVENTS, JSON.stringify(file, null, 1) + "\n");

  console.log(
    `事件 ${file.stats.total} 条（落地点 ${placed}，有明确时间 ${file.stats.explicit}），` +
      `热点 ${sources.hot.posts} 条${sources.hot.error ? `（${sources.hot.error}）` : ""}，` +
      `羽球 ${sources.badminton.matches} 场${sources.badminton.error ? `（${sources.badminton.error}）` : ""}`,
  );
  console.log(`写入 campus/events.json 与 campus/gazetteer.json（词表 ${gaz.entries.length} 条）`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
