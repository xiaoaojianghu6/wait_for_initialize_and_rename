import type { ExploreCategory, ExplorePlace } from "./model";
import { LANDMARK_V11_ASSETS } from "../art/landmark-assets";

type RawPlace = { sourcePlaceId?: number; name: string; kind: string; category: string;
  buildingId?: string; coordinates: [number, number]; note: string };
type FeaturedPlace = { id: string; buildingId?: string; name: string; category: ExploreCategory;
  achievement: string; preferred?: [number, number] };

/** These are semantic bindings to existing campus destinations, never prototype x/y. */
const FEATURED: readonly FeaturedPlace[] = [
  { id: "library", buildingId: "way/1023153414", name: "主校区图书馆", category: "学习", achievement: "无敌卷王锦旗", preferred: [114.4059363, 30.514695408333328] },
  { id: "museum", buildingId: "way/104635265", name: "校史馆", category: "学习", achievement: "校史考古学家", preferred: [114.40779878571428, 30.51387517142857] },
  { id: "west12", buildingId: "relation/13699933", name: "西十二楼", category: "学习", achievement: "早八续命王", preferred: [114.40154415172415, 30.511207] },
  { id: "east9", buildingId: "way/1023544717", name: "东九教学楼", category: "学习", achievement: "学海探险家", preferred: [114.42112470810812, 30.51581644594595] },
  { id: "field", buildingId: "way/98865266", name: "中心操场", category: "运动", achievement: "夜跑幽灵勋章", preferred: [114.4135219153846, 30.511549984615385] },
  { id: "gym", buildingId: "way/1023153563", name: "光谷体育馆", category: "运动", achievement: "运动能量王", preferred: [114.41268715142857, 30.51038785142857] },
  { id: "southgate", name: "南大门", category: "生活", achievement: "校园开荒者", preferred: [114.4080447, 30.510246] },
];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function point(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85.051129;
}
function squaredDistance(a: [number, number], b: [number, number]): number {
  return ((a[0] - b[0]) * Math.cos(b[1] * Math.PI / 180)) ** 2 + (a[1] - b[1]) ** 2;
}
function categoryOf(place: RawPlace): ExploreCategory {
  if (place.category === "sports" || ["pitch", "sports_centre", "sports_hall"].includes(place.kind)) return "运动";
  if (["teaching", "college"].includes(place.category) || ["library", "university"].includes(place.kind)
    || /图书馆|教学楼|校史馆/.test(place.name)) return "学习";
  if (/亭$|公园|^青年园$|^喻家湖$|^喻家山$|^东九湖$/.test(place.name)) return "风景";
  return "生活";
}

/** Runtime projection only; original source features/IDs/categories/coordinates stay untouched. */
export function buildExplorePlaces(collection: unknown): ExplorePlace[] {
  if (!record(collection) || !Array.isArray(collection.features)) return [];
  const raw: RawPlace[] = collection.features.flatMap((feature: unknown): RawPlace[] => {
    if (!record(feature) || !record(feature.properties) || !record(feature.geometry)
      || feature.geometry.type !== "Point" || !point(feature.geometry.coordinates)) return [];
    const p = feature.properties;
    if (typeof p.name !== "string" || !p.name.trim()) return [];
    return [{ name: p.name.trim(), kind: String(p.kind ?? "poi"), category: String(p.category ?? "other"),
      coordinates: [...feature.geometry.coordinates] as [number, number],
      sourcePlaceId: typeof p.id === "number" && Number.isSafeInteger(p.id) ? p.id : undefined,
      buildingId: typeof p.dupOfBuilding === "string" && /^(way|relation|node)\/\d+(?:\/\d+)*$/.test(p.dupOfBuilding) ? p.dupOfBuilding : undefined,
      note: typeof p.note === "string" ? p.note : "" }];
  });
  const selected = new Map<RawPlace, FeaturedPlace>();
  for (const featured of FEATURED) {
    const candidates = raw.filter(p => featured.buildingId ? p.buildingId === featured.buildingId : p.name === featured.name);
    candidates.sort((a, b) => Number(b.name === featured.name) - Number(a.name === featured.name)
      || (featured.preferred ? squaredDistance(a.coordinates, featured.preferred) - squaredDistance(b.coordinates, featured.preferred) : 0)
      || a.name.localeCompare(b.name, "zh-CN") || a.coordinates[0] - b.coordinates[0] || a.coordinates[1] - b.coordinates[1]);
    if (candidates[0]) selected.set(candidates[0], featured);
  }
  const places = new Map<string, ExplorePlace>();
  // Some upstream dupOfBuilding values repeat at distant locations. They are associations,
  // not unique businesses: preserve every actual point and its own navigation destination.
  for (const p of raw) {
    const featured = selected.get(p);
    const key = featured?.id ?? `poi:${encodeURIComponent(p.kind)}:${encodeURIComponent(p.name)}:${p.coordinates.map(n => n.toFixed(6)).join(",")}`;
    if (places.has(key)) continue;
    const category = featured?.category ?? categoryOf(p);
    const art = LANDMARK_V11_ASSETS.find(a => a.buildingId === p.buildingId);
    places.set(key, {
      id: key, name: p.name, category, coordinates: [...p.coordinates],
      ...(art ? { displayCoordinates: [...art.displayAnchor] as [number, number] } : {}),
      ...(p.buildingId ? { buildingId: p.buildingId } : {}),
      ...(p.sourcePlaceId !== undefined ? { sourcePlaceId: p.sourcePlaceId } : {}),
      featured: Boolean(featured || p.name === "醉晚亭"),
      achievement: featured?.achievement ?? (category === "风景" ? "校园漫游家" : `${p.name}探索者`),
      description: p.note || `在${p.name}留下你的校园故事。到访记录由你主动确认，仅保存在此浏览器。`,
    });
  }
  return [...places.values()].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || a.name.localeCompare(b.name, "zh-CN"));
}

export type MapPlaceSelection = { id?: string | number; name: string; lng: number; lat: number };
/** Existing map cards still carry the business ID; map it without coercing OSM IDs to numbers. */
export function resolveExplorePlace(selection: MapPlaceSelection, places: readonly ExplorePlace[]): ExplorePlace | undefined {
  const direct = selection.id === undefined ? undefined : places.find(p => p.id === selection.id
    || (typeof selection.id === "number" && p.sourcePlaceId === selection.id));
  if (direct) return direct;
  const byBuilding = typeof selection.id === "string" ? places.filter(p => p.buildingId === selection.id) : [];
  const candidates = byBuilding.length ? byBuilding : places.filter(p => p.name === selection.name);
  const coordinates: [number, number] = [selection.lng, selection.lat];
  candidates.sort((a, b) => squaredDistance(a.coordinates, coordinates) - squaredDistance(b.coordinates, coordinates));
  // Name fallback is local to the actual clicked destination, not any similarly named campus.
  return candidates[0] && squaredDistance(candidates[0].coordinates, coordinates) < (200 / 111320) ** 2 ? candidates[0] : undefined;
}
