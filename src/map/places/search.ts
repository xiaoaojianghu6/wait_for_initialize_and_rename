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
};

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
export function searchPlaces(
  q: string,
  limit = 20,
  from?: { lng: number; lat: number },
): Place[] {
  const query = q.trim();
  if (!query) return [];
  const hits: { p: Place; aliasHit: boolean }[] = [];
  for (const p of loadPlaces()) {
    if (p.name.includes(query)) hits.push({ p, aliasHit: false });
    else if (p.aliases?.some((a) => a.includes(query))) hits.push({ p, aliasHit: true });
  }
  const dist = (p: Place) =>
    from ? (p.lng - from.lng) ** 2 + (p.lat - from.lat) ** 2 : 0;
  hits.sort(
    (a, b) =>
      Number(a.aliasHit) - Number(b.aliasHit) ||
      a.p.name.length - b.p.name.length ||
      dist(a.p) - dist(b.p) ||
      a.p.id - b.p.id,
  );
  return hits.slice(0, limit).map((h) => h.p);
}
