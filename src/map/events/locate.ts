/**
 * 从一段中文里找出「这件事发生在哪儿、什么时候」。
 *
 * 冰岩热帖没有地点字段也没有活动时间字段，只有标题、正文和发布时刻。
 * 这里的做法是「词典最长匹配 + 教室号规则」，不训练模型、不生成地名：
 * 匹配不到就不落点，宁可少一条，也不能把社团活动挂到随便哪栋楼上。
 * 时间同理，分三档诚实标注：正文写清 / 由发布日推算 / 只有发布时刻。
 */
import type { Place } from "@/map/places/search";

export type GazetteerEntry = {
  surface: string;
  placeId: number;
  name: string;
  lng: number;
  lat: number;
  category?: string;
};

/** surface→条目，按字符串长度倒序，保证「东九教学楼」比「东九」先匹配上 */
export type Gazetteer = {
  entries: GazetteerEntry[];
  bySurface: Map<string, GazetteerEntry>;
};

/** 归一：全角数字/字母转半角，去掉空白与常见虚词前缀，统一楼里的「栋/号楼」写法 */
export function normalizeSurface(raw: string): string {
  let s = raw.trim();
  s = s.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  s = s.replace(/\s+/g, "");
  s = s.replace(/^(华中科技大学|华中大|华科|学校)/, "");
  return s;
}

/**
 * 从地点与建筑名录建词表。
 * 只用「有名字、名字至少两个字」的条目；和楼同名的重复点优先取不重复的那条。
 */
export function buildGazetteer(places: Place[]): Gazetteer {
  const bySurface = new Map<string, GazetteerEntry>();
  const ordered = [...places].sort((a, b) => {
    // dupOfBuilding 是挂在楼上的同名重复点，能不用就不用
    const da = "dupOfBuilding" in a ? 1 : 0;
    const db = "dupOfBuilding" in b ? 1 : 0;
    return da - db;
  });
  for (const p of ordered) {
    const surfaces = [p.name, ...(p.aliases ?? [])];
    for (const raw of surfaces) {
      if (!raw) continue;
      const surface = normalizeSurface(raw);
      if (surface.length < 2) continue;
      if (bySurface.has(surface)) continue;
      bySurface.set(surface, {
        surface,
        placeId: p.id,
        name: p.name,
        lng: p.lng,
        lat: p.lat,
        category: p.category,
      });
    }
  }
  const entries = [...bySurface.values()].sort((a, b) => b.surface.length - a.surface.length);
  return { entries, bySurface };
}

export type PlaceHit = {
  surface: string;
  entry: GazetteerEntry;
  /** 匹配方式：词典 / 教室号规则 */
  how: "gazetteer" | "classroom";
  /** 教室号（只有教室号规则会填） */
  room?: string;
};

const CLASSROOM_RE =
  /([东西南北])?([一二三四五六七八九十]{1,3}|\d{1,2})(?:号)?(?:教学)?楼\s*([A-D])?\s*(\d{3})(?:\s*[-－—~]\s*(\d{3}))?/g;

/** 在文本里找地点：先做教室号规则（信息更精确），再用词表做最长匹配，重叠的只留一次 */
export function findPlaces(text: string, gaz: Gazetteer): PlaceHit[] {
  const hits: PlaceHit[] = [];
  const taken: [number, number][] = [];

  const overlap = (a: number, b: number) => taken.some(([x, y]) => a < y && b > x);

  CLASSROOM_RE.lastIndex = 0;
  for (let m = CLASSROOM_RE.exec(text); m; m = CLASSROOM_RE.exec(text)) {
    const [whole, dir, num, zone, room] = m;
    if (!dir || !num) continue;
    const start = m.index;
    const end = start + whole.length;
    // 教室号本身可能被词表里的「东一楼」覆盖，先记下来，后面跳过重叠
    taken.push([start, end]);
    hits.push({
      surface: `${dir}${num}楼${zone ?? ""}${room}`,
      entry: resolveClassroomBuilding(`${dir}${num}`, gaz),
      how: "classroom",
      room: `${zone ?? ""}${room}${m[5] ? `-${m[5]}` : ""}`,
    });
  }

  for (const entry of gaz.entries) {
    let from = text.indexOf(entry.surface);
    while (from !== -1) {
      const end = from + entry.surface.length;
      // 整段被教室号吃掉了就不再重复计
      if (!overlap(from, end)) {
        taken.push([from, end]);
        hits.push({ surface: entry.surface, entry, how: "gazetteer" });
        break;
      }
      from = text.indexOf(entry.surface, from + 1);
    }
  }

  return hits.sort((a, b) => b.surface.length - a.surface.length);
}

/** 「东一」→ 尽量找到「东一楼」这类建筑；找不到就退化成同名地点 */
function resolveClassroomBuilding(base: string, gaz: Gazetteer): GazetteerEntry {
  for (const candidate of [`${base}楼`, `${base}教学楼`, `${base}舍`]) {
    const hit = gaz.bySurface.get(candidate);
    if (hit) return hit;
  }
  return { surface: base, placeId: -1, name: `${base}楼`, lng: NaN, lat: NaN };
}

// ---------------------------------------------------------------- 时间

export type TimeKind = "explicit" | "inferred" | "publish_only";

export type ParsedTime = {
  kind: TimeKind;
  /** ISO 时间（带 +08:00） */
  start?: string;
  end?: string;
  /** 正文里命中的原话，方便人核对 */
  text?: string;
};

const RANGE_RE =
  /(\d{1,2})[:：](\d{2})\s*[~～\-—－至到]\s*(\d{1,2})[:：](\d{2})/;
const SINGLE_TIME_RE = /(\d{1,2})[:：](\d{2})/;
const CN_HOUR_RE = /(上午|下午|晚上|晚|中午|早上)?\s*(\d{1,2})点(半|(\d{1,2})分?)?/;
const MONTH_DAY_RE = /(\d{1,2})\s*[月.]\s*(\d{1,2})\s*[日号]?/;
const RELATIVE_RE = /(今天|今日|明天|明日|后天|大后天)/;

function iso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const off = "+08:00";
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:00${off}`
  );
}

/** 发布日在东八区，用它当「日期没写年份」时的基准 */
function shanghaiNow(publishISO: string): Date {
  const d = new Date(publishISO);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/**
 * 解析活动时间。
 * - explicit：正文既写了日期（几月几号）又写了钟点，敢当活动时间用
 * - inferred：只写了日期或只写了相对词（今天/明天）或只写了钟点，要靠发布日推
 * - publish_only：什么都没写，只有发布时刻
 */
export function parseTime(text: string, publishISO: string): ParsedTime {
  const base = shanghaiNow(publishISO);
  const md = MONTH_DAY_RE.exec(text);
  const rel = RELATIVE_RE.exec(text);
  const range = RANGE_RE.exec(text);
  const single = range ? null : SINGLE_TIME_RE.exec(text);
  const cnHour = range || single ? null : CN_HOUR_RE.exec(text);

  if (!md && !rel && !range && !single && !cnHour) return { kind: "publish_only" };

  let day: Date | null = null;
  if (md) {
    const month = Number(md[1]);
    const date = Number(md[2]);
    if (month >= 1 && month <= 12 && date >= 1 && date <= 31) {
      const year = base.getFullYear();
      const d = new Date(year, month - 1, date, 0, 0, 0);
      // 明显早于发布日的，八成指明年
      if (d.getTime() < base.getTime() - 45 * 86400_000) d.setFullYear(year + 1);
      // 离发布日太远的日期不认：多半是「2.01」「7-05」这种被当成月日的编号，
      // 推出来会是半年后，宁可不给时间也不编造。
      day = Math.abs(d.getTime() - base.getTime()) > 45 * 86400_000 ? null : d;
    }
  } else if (rel) {
    const offset = rel[1] === "今天" || rel[1] === "今日" ? 0 : rel[1] === "明天" || rel[1] === "明日" ? 1 : rel[1] === "后天" ? 2 : 3;
    day = new Date(base.getTime() + offset * 86400_000);
  }

  let startHM: [number, number] | null = null;
  let endHM: [number, number] | null = null;
  if (range) {
    startHM = [Number(range[1]), Number(range[2])];
    endHM = [Number(range[3]), Number(range[4])];
  } else if (single) {
    startHM = [Number(single[1]), Number(single[2])];
  } else if (cnHour) {
    const marker = cnHour[1] ?? "";
    let hour = Number(cnHour[2]);
    const minute = cnHour[3] === "半" ? 30 : cnHour[4] ? Number(cnHour[4]) : 0;
    if (["下午", "晚上", "晚"].includes(marker) && hour < 12) hour += 12;
    if (marker === "中午" && hour < 11) hour += 12;
    startHM = [hour, minute];
  }

  const quoted = (range ?? single ?? cnHour ?? md ?? rel)?.[0];

  if (day && startHM) {
    const s = new Date(day);
    s.setHours(startHM[0], startHM[1], 0, 0);
    const e = new Date(day);
    if (endHM) e.setHours(endHM[0], endHM[1], 0, 0);
    else e.setTime(s.getTime() + 2 * 3600_000); // 没写结束时间，按两小时算
    const explicit = Boolean(md) && Boolean(range || single || cnHour);
    return { kind: explicit ? "explicit" : "inferred", start: iso(s), end: iso(e), text: quoted };
  }

  if (startHM) {
    // 只有钟点没有日期：当发布当天，但过期的顺延一天
    const s = new Date(base);
    s.setHours(startHM[0], startHM[1], 0, 0);
    if (s.getTime() < base.getTime() - 6 * 3600_000) s.setDate(s.getDate() + 1);
    const e = new Date(s);
    if (endHM) e.setHours(endHM[0], endHM[1], 0, 0);
    else e.setTime(s.getTime() + 2 * 3600_000);
    return { kind: "inferred", start: iso(s), end: iso(e), text: quoted };
  }

  // 只有日期（几月几号）还算信息；只有「今天/明天」而没有钟点，多半是「今日小雪」这类节气话，不当活动时间
  if (day && md) return { kind: "inferred", start: iso(day), text: quoted };
  return { kind: "publish_only" };
}

// ---------------------------------------------------------------- 汇总

export type Located = {
  place: GazetteerEntry | null;
  hits: PlaceHit[];
  room?: string;
  time: ParsedTime;
  /** 0–1：地点 0.5 + 时间 0.3 + 来源 0.2 */
  confidence: number;
};

export function locate(text: string, publishISO: string, gaz: Gazetteer, sourceWeight = 0.7): Located {
  const hits = findPlaces(text, gaz);
  const top = hits[0] ?? null;
  const place = top && top.entry.placeId > 0 ? top.entry : null;
  const time = parseTime(text, publishISO);

  const placeScore = !place ? 0 : top?.how === "classroom" ? 0.9 : 1;
  const timeScore = time.kind === "explicit" ? 1 : time.kind === "inferred" ? 0.6 : 0.2;
  const confidence = Number((0.5 * placeScore + 0.3 * timeScore + 0.2 * sourceWeight).toFixed(2));

  return { place, hits, room: top?.how === "classroom" ? top.room : undefined, time, confidence };
}
