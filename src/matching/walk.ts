/**
 * 对接成功后的步行时间：两条条目的地点之间，按真实步行路网（A*）估算几分钟。
 *
 * 详细地点不参与匹配打分（用户决定：文本才是主要打分模态）。
 * 步行时间只在这里算，在对接成功后作为信息展示。
 * 任何一方没选地点、或路网算不出路线时返回 null。
 */

import { planRoute } from "@/map/graph/load";
import { loadPlaces } from "@/map/places/search";
import type { Item } from "./item";

let cache: Map<number, [number, number]> | null = null;

function placeCoords(): Map<number, [number, number]> {
  if (!cache || process.env.NODE_ENV === "development") {
    try {
      cache = new Map(loadPlaces().map((p) => [p.id, [p.lng, p.lat] as [number, number]]));
    } catch {
      cache = new Map();
    }
  }
  return cache;
}

export function walkMinutesBetween(a: Item, b: Item): number | null {
  if (a.placeId == null || b.placeId == null) return null;
  const coords = placeCoords();
  const from = coords.get(a.placeId);
  const to = coords.get(b.placeId);
  if (!from || !to) return null;
  try {
    const result = planRoute(from, to, "walk");
    return result ? Math.round(result.minutes) : null;
  } catch {
    return null;
  }
}
