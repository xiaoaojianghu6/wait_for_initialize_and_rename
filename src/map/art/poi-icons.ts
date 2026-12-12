import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap, SymbolLayerSpecification } from "maplibre-gl";
import {
  ART_LAYER_IDS, ART_ZOOM, POI_ASSETS, isApprovedPoiAsset,
  type ArtPoiCategory, type PoiAsset,
} from "./asset-registry";
import { POI_CATEGORIES } from "../category";
import { POI_ART_RULES, POI_PROGRESSIVE_FILTER, poiCategoryFilterExpression } from "./poi-data";
export { poiArtCategory, poiCategoryFilterExpression } from "./poi-data";

type ArtImage = Parameters<MapLibreMap["addImage"]>[1];
export type PoiImageMap = {
  hasImage(id: string): boolean;
  loadImage(url: string): Promise<{ data: ArtImage }>;
  addImage(id: string, image: ArtImage, options: { pixelRatio: number; sdf: false }): unknown;
};
export type PoiImageOptions = {
  assets?: readonly PoiAsset[];
  registry?: readonly PoiAsset[];
  /** The lifecycle owner invalidates this when a style changes or the map unmounts. */
  isCurrent?: () => boolean;
};

/** An empty approved registry performs no I/O. A missing/failed PNG leaves legacy circles intact. */
export async function registerPoiImages(map: PoiImageMap, options: PoiImageOptions = {}): Promise<ReadonlySet<ArtPoiCategory>> {
  const assets = options.registry ?? options.assets ?? POI_ASSETS;
  const isCurrent = options.isCurrent ?? (() => true);
  const loaded = new Set<ArtPoiCategory>();
  await Promise.all(assets.filter(isApprovedPoiAsset).map(async (asset) => {
    if (!isCurrent()) return;
    try {
      if (!map.hasImage(asset.imageId)) {
        const image = await map.loadImage(asset.url);
        if (!isCurrent()) return;
        if (image.data.width !== asset.png.width || image.data.height !== asset.png.height) return;
        // A concurrent registration may have finished while this image was loading.
        if (!map.hasImage(asset.imageId)) map.addImage(asset.imageId, image.data, { pixelRatio: asset.png.pixelRatio, sdf: false });
      }
      if (isCurrent() && map.hasImage(asset.imageId)) loaded.add(asset.category);
    } catch {
      // No image means no symbol for this category; retain the existing POI marker.
    }
  }));
  return isCurrent() ? loaded : new Set();
}

export const POI_ART_INTERACTIVE_LAYER_IDS = [ART_LAYER_IDS.poi] as const;

/** Shares the original source and IDs, including existing building-backed destinations. */
export function createPoiIconLayer(
  loaded: ReadonlySet<ArtPoiCategory>,
  extraFilter?: FilterSpecification,
): SymbolLayerSpecification | null {
  const rules = POI_ART_RULES.filter((rule) => loaded.has(rule.category));
  if (!rules.length) return null;
  const condition = (rule: (typeof POI_ART_RULES)[number]) => poiCategoryFilterExpression(rule.category) as ExpressionSpecification;
  return {
    id: ART_LAYER_IDS.poi,
    type: "symbol",
    source: "pois",
    minzoom: ART_ZOOM.poiMin,
    filter: ["all", POI_PROGRESSIVE_FILTER, ["any", ...rules.map(condition)], ...(extraFilter ? [extraFilter] : [])] as FilterSpecification,
    layout: {
      "icon-image": ["case", ...rules.flatMap((rule) => [condition(rule), `art-poi-${rule.category}`]), ""] as never,
      "icon-size": 1,
      "icon-anchor": "center",
      "icon-padding": 3,
      "icon-allow-overlap": false,
      "icon-ignore-placement": false,
      // Known campus destinations and utility facilities claim space before generic pitches.
      "symbol-sort-key": ["match", ["get", "kind"], "library", 0, "print", 2, "charging", 3, "parcel", 4, "bicycle_parking", 6, 8],
    },
  };
}

type PoiFilterMap = Pick<MapLibreMap, "getLayer" | "setFilter">;
const LEGACY_POI_FILTER: FilterSpecification = [
  "all", ["in", ["get", "category"], ["literal", [...POI_CATEGORIES]]], ["!", ["has", "dupOfBuilding"]],
];

/** Replayed after each style installation. Native circles stay as collision/image fallback. */
export function syncPoiArtFilter(map: PoiFilterMap, loaded: ReadonlySet<ArtPoiCategory>, selected: ArtPoiCategory | null): void {
  const categoryFilter = selected ? poiCategoryFilterExpression(selected) : undefined;
  const layer = createPoiIconLayer(loaded, categoryFilter);
  if (map.getLayer(ART_LAYER_IDS.poi)) map.setFilter(ART_LAYER_IDS.poi, layer?.filter ?? ["==", ["literal", 1], 0]);
  const missing = POI_ART_RULES.filter((rule) => !loaded.has(rule.category));
  // A building-backed destination normally has no duplicate circle. If its PNG failed,
  // expose the existing point as a progressive marker without changing source data.
  const circleFilter: FilterSpecification = categoryFilter ?? (missing.length ? [
    "any", LEGACY_POI_FILTER,
    ["all", POI_PROGRESSIVE_FILTER, ["any", ...missing.map((rule) => poiCategoryFilterExpression(rule.category))]],
  ] as FilterSpecification : LEGACY_POI_FILTER);
  if (map.getLayer("pois-circle")) map.setFilter("pois-circle", circleFilter);
  if (map.getLayer("pois-label")) map.setFilter("pois-label", categoryFilter ?? LEGACY_POI_FILTER);
}
