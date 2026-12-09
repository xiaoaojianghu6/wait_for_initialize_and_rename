/**
 * 地点检索。
 *
 * 数据来自 campus/places.json（OSM 里的建筑、道路和 POI，含人工标注补充）。
 * OSM 的 POI 密度远不够用——自建 POI 库与公开资料补充在持续填这个缺口。
 */
import { readCampusJson } from "@/core/campus-data";

export type Place = {
  id: number;
  name: string;
  kind: string;
  lng: number;
  lat: number;
  category?: string;
  source?: string;
  aliases?: string[];
  note?: string;
  /** 和某栋楼是同一个地方（同 id 或同名），地图上不再重复画点 */
  dupOfBuilding?: string;
  /** 给了参照点时附带的直线距离（米），界面显示「距你 x 米」并参与同档排序 */
  meters?: number;
};

/** 两点直线距离（米）。只用来排序和显示，寻路距离另算 */
export function distanceMeters(
  a: { lng: number; lat: number },
  b: { lng: number; lat: number },
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function loadPlaces(): Place[] {
  return readCampusJson<Place[]>("places.json");
}

/**
 * 按名称子串匹配，别名也算命中。中文不分词，直接 includes 最直接。
 * 匹配不上就是匹配不上，不做模糊纠错——那会给出看起来对其实错的结果。
 *
 * 排序：名字命中的排在别名命中前面；同档里名称短的排前面
 * （「东九」比「东九楼北侧配电房」更可能是想找的）。
 * 给了 from 坐标时，同档再按距离近的先排。
 */
/**
 * 把口语化的问法削成地名。
 *
 * 人说「最近的充电桩」「南大门在哪里」，地名其实只有中间那几个字；
 * 不认识「最近的」这几个字就一个结果都搜不到。只在开头/结尾削，
 * 不动中间，避免把「西区停车棚充电点」这类真名字削坏。
 */
export function normalize(q: string): string {
  return q
    .trim()
    .replace(/^(请问一下|请问|帮我找找|帮我找|找一下|我想找|我要找|离我最近的|离我最近|最近的|附近的|周边的|这附近的)+/, "")
    .replace(/(在哪里|在哪儿|在哪|怎么走|怎么去|的位置|位置)$/, "")
    .trim();
}

export function searchPlaces(
  q: string,
  limit = 20,
  from?: { lng: number; lat: number },
): Place[] {
  const query = normalize(q);
  if (!query) return [];
  const hits: { p: Place; aliasHit: boolean; where: number }[] = [];
  for (const p of loadPlaces()) {
    // where：0 名字就是这个、1 名字开头就是它、2 名字中间含它。越靠前越可能是想找的
    if (p.name === query) hits.push({ p, aliasHit: false, where: 0 });
    else if (p.name.startsWith(query)) hits.push({ p, aliasHit: false, where: 1 });
    else if (p.name.includes(query)) hits.push({ p, aliasHit: false, where: 2 });
    else if (p.aliases?.some((a) => a === query)) hits.push({ p, aliasHit: true, where: 0 });
    else if (p.aliases?.some((a) => a.startsWith(query))) hits.push({ p, aliasHit: true, where: 1 });
    else if (p.aliases?.some((a) => a.includes(query))) hits.push({ p, aliasHit: true, where: 2 });
  }
  // 用米而不是经纬度差的平方：经度和纬度的度数在武汉不是同一个长度，混着比会排错
  const dist = (p: Place) => (from ? distanceMeters(from, p) : 0);
  // 有参照点时距离优先（搜「充电桩」就该先给最近的），没参照点时才靠名字长短判断
  // 「东九」比「东九楼北侧配电房」更可能是想找的。
  hits.sort((a, b) => {
    const byAlias = Number(a.aliasHit) - Number(b.aliasHit);
    if (byAlias) return byAlias;
    const byWhere = a.where - b.where;
    if (byWhere) return byWhere;
    if (!from) {
      const byLen = a.p.name.length - b.p.name.length;
      if (byLen) return byLen;
    }
    return dist(a.p) - dist(b.p) || a.p.id - b.p.id;
  });
  return hits.slice(0, limit).map((h) =>
    from ? { ...h.p, meters: Math.round(distanceMeters(from, h.p)) } : h.p,
  );
}
