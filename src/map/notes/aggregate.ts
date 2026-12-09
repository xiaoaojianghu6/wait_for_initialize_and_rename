/**
 * 地点留言：同学在某栋楼、某个店贴一句「这家蛋糕店新出的不错」。
 *
 * 热度不按条数算，按**不同的人**算：一个人刷十条不算热，三个人说好才算。
 * 留言只存在本机 campus/notes.json（不进 git），跟标注一样是运行时数据。
 */

export type Note = {
  id: string;
  /** 贴在哪个地点上（places.json 里的 id；没匹配到时用 0） */
  placeId: number;
  placeName: string;
  lng: number;
  lat: number;
  /** 一句话，太长的不收 */
  text: string;
  /** 可选的一个标签，例如「好吃」「安静」「人少」 */
  tag?: string;
  /** 谁写的：匿名自报，跟标注同一套 */
  author: string;
  /** 人和层的身份 id：同一个人改名也算同一票 */
  authorId?: string;
  createdAt: string;
};

export type PlaceHeat = {
  placeId: number;
  placeName: string;
  lng: number;
  lat: number;
  /** 留言条数 */
  count: number;
  /** 有多少个不同的人说过 */
  voices: number;
  /** 出现最多的标签，最多三个 */
  tags: string[];
  /** 三个人以上说过才算热门 */
  hot: boolean;
  /** 最新一句，卡片上直接给人看 */
  latest: string;
  latestAt: string;
};

export const HOT_VOICES = 3;
export const NOTE_MAX_LENGTH = 80;

/** 一条留言能不能收：空的不收，太长的截断 */
export function sanitizeNote(
  raw: Partial<Note> & { text?: string },
): Pick<Note, "text" | "tag"> | null {
  const text = (raw.text ?? "").trim().replace(/\s+/g, " ");
  if (!text) return null;
  const tag = (raw.tag ?? "").trim().slice(0, 8) || undefined;
  return { text: text.slice(0, NOTE_MAX_LENGTH), tag };
}

/**
 * 按地点聚合出热度。同一个人在一个地点说多次只算一个声音，
 * 但条数照实计——这样「一个人刷」和「三个朋友都夸」在界面上分得开。
 */
export function aggregateHeat(notes: Note[]): PlaceHeat[] {
  const byPlace = new Map<number, Note[]>();
  for (const n of notes) {
    const key = Number.isFinite(n.placeId) ? n.placeId : 0;
    const list = byPlace.get(key);
    if (list) list.push(n);
    else byPlace.set(key, [n]);
  }

  const out: PlaceHeat[] = [];
  for (const [placeId, list] of byPlace) {
    const voices = new Set(list.map((n) => n.authorId || n.author || "匿名")).size;
    const tagCount = new Map<string, number>();
    for (const n of list) {
      if (!n.tag) continue;
      tagCount.set(n.tag, (tagCount.get(n.tag) ?? 0) + 1);
    }
    const tags = [...tagCount.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"))
      .slice(0, 3)
      .map(([t]) => t);
    const latest = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    out.push({
      placeId,
      placeName: latest.placeName,
      lng: latest.lng,
      lat: latest.lat,
      count: list.length,
      voices,
      tags,
      hot: voices >= HOT_VOICES,
      latest: latest.text,
      latestAt: latest.createdAt,
    });
  }
  // 热门排前面，同样热的按人多的排
  return out.sort((a, b) => Number(b.hot) - Number(a.hot) || b.voices - a.voices);
}
