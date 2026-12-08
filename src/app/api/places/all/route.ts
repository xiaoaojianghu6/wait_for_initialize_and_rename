import { jsonResponse } from "@/core/http";
import { loadPlaces } from "@/map/places/search";

/**
 * 全部地点的 GeoJSON，供地图叠加标注图层。
 *
 * 通用底图上校园建筑是灰块没有名字，叠加自己的地点库才有「校园地图」的样子。
 */
export async function GET() {
  const features = loadPlaces().map((p) => ({
    type: "Feature" as const,
    properties: {
      id: p.id,
      name: p.name,
      kind: p.kind,
      category: p.category ?? null,
      source: p.source ?? null,
      note: p.note ?? null,
    },
    geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
  }));
  return jsonResponse({ type: "FeatureCollection", features });
}
