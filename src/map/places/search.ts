/**
 * 地点检索。
 *
 * 数据来自 campus/places.json（OSM 里的建筑、道路和 POI）。
 * 目前只有 475 个，OSM 的 POI 密度远不够用——这是后续自建 POI 库要解决的。
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

export type Place = {
  id: number;
  name: string;
  kind: string;
  lng: number;
  lat: number;
};

let cache: Place[] | null = null;

export function loadPlaces(): Place[] {
  if (!cache) {
    const path = join(process.cwd(), "campus/places.json");
    cache = JSON.parse(readFileSync(path, "utf8")) as Place[];
  }
  return cache;
}

/**
 * 按名称子串匹配。中文不分词，直接 includes 最直接。
 * 匹配不上就是匹配不上，不做模糊纠错——那会给出看起来对其实错的结果。
 */
export function searchPlaces(q: string, limit = 20): Place[] {
  const query = q.trim();
  if (!query) return [];
  const hits = loadPlaces().filter((p) => p.name.includes(query));
  // 名称短的排前面：「东九」比「东九楼北侧配电房」更可能是想找的
  hits.sort((a, b) => a.name.length - b.name.length || a.id - b.id);
  return hits.slice(0, limit);
}
