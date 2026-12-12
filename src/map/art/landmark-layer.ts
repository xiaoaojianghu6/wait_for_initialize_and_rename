/** L3 miniature landmarks. Legacy V1.0 review helpers remain available below. */
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibreMap, SymbolLayerSpecification } from "maplibre-gl";
import type { Category } from "../category";
import { buildingFillFilter, withUnnamedOnly } from "../layers/filters";
import { pointInPolygon } from "../locate/geo";
import { LANDMARK_V11_ASSETS, type LandmarkPoint, type LandmarkV11Asset } from "./landmark-assets";
import { PIXEL_BUILDING_LAYER_IDS } from "./pixel-textures";
import {
  ART_ZOOM, LANDMARK_ASSETS, LANDMARK_BUILDINGS,
  isLocalPngUrl, isReviewedPng, parseLandmarkMetadata,
  type LandmarkAsset, type LandmarkMetadata, type MapPoint,
} from "./asset-registry";

export type PreparedLandmark = LandmarkAsset & {
  metadata: LandmarkMetadata;
  baseUrl: string;
  shadowUrl: string;
  displayAnchor: MapPoint;
  navigationPoint: MapPoint;
};

function isMapPoint(value: MapPoint | null): value is MapPoint {
  return Boolean(value && value.length === 2 && value.every(Number.isFinite)
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85.051129);
}

/** Keyed by original building ID. Display points never become routing destinations implicitly. */
export function prepareLandmarks(assets: readonly LandmarkAsset[] = LANDMARK_ASSETS): PreparedLandmark[] {
  const ready: PreparedLandmark[] = [];
  for (const asset of assets) {
    if (asset.approvalStatus !== "approved" || asset.buildingId !== LANDMARK_BUILDINGS[asset.id]) continue;
    const metadata = parseLandmarkMetadata(asset.metadata);
    const review = asset.manualReview;
    if (!metadata || metadata.approvalStatus !== "approved"
      || metadata.logicalWidth !== (asset.id === "east9" ? 384 : 256) || metadata.logicalHeight !== 256
      || !review?.anchorReviewed || !review.referenceRightsConfirmed || !review.displayAnchorReviewed || !review.navigationPointReviewed
      || !isLocalPngUrl(asset.baseUrl) || !isLocalPngUrl(asset.shadowUrl)
      || !isReviewedPng(asset.basePng, metadata.logicalWidth, metadata.logicalHeight)
      || !isReviewedPng(asset.shadowPng, metadata.logicalWidth, metadata.logicalHeight)
      || asset.basePng.pixelRatio !== asset.shadowPng.pixelRatio
      || !isMapPoint(asset.displayAnchor) || !isMapPoint(asset.navigationPoint)) continue;
    ready.push({ ...asset, metadata, baseUrl: asset.baseUrl, shadowUrl: asset.shadowUrl,
      displayAnchor: [...asset.displayAnchor], navigationPoint: [...asset.navigationPoint] });
  }
  return ready;
}

/** MapLibre icon-offset is in logical image pixels and is applied relative to the centre anchor. */
export function landmarkAnchorOffset(metadata: LandmarkMetadata): [number, number] {
  return [(0.5 - metadata.anchorUV[0]) * metadata.logicalWidth, (0.5 - metadata.anchorUV[1]) * metadata.logicalHeight];
}

export function landmarkVisibleAtZoom(zoom: number, minZoom: number = ART_ZOOM.landmarkMin): boolean {
  return Number.isFinite(zoom) && Number.isFinite(minZoom) && zoom >= minZoom;
}

/** The layer shares the existing art IDs, but never replaces the original building source. */
export const LANDMARK_SOURCE_ID = "art-landmarks";
export const LANDMARK_BASE_LAYER_ID = "art-landmark-base";
export const LANDMARK_INTERACTIVE_LAYER_IDS = [LANDMARK_BASE_LAYER_ID] as const;
export const LANDMARK_V11_MIN_ZOOM = 17.5;
export const LANDMARK_ZOOM_STOPS = [17.5, 18, 18.5, 19, 20, 21] as const;
const LANDMARK_SCALE_PROPERTIES = LANDMARK_ZOOM_STOPS.map((zoom) => `imageScaleAt${String(zoom).replace(".", "_")}`);

/** Small read-only shape that accepts the existing buildings and /api/places/all collections. */
export type LandmarkDataCollection = {
  type: string;
  features: { properties: Record<string, unknown> | null; geometry: unknown }[];
};

export type BoundLandmark = {
  asset: LandmarkV11Asset;
  footprint: LandmarkFootprint;
  feature: {
    type: "Feature";
    id: string;
    geometry: { type: "Point"; coordinates: [number, number] };
    properties: Record<string, unknown>;
  };
};

type LandmarkFeatureCollection = { type: "FeatureCollection"; features: BoundLandmark["feature"][] };

export type LandmarkFootprint = {
  /** Derived from the current Polygon/MultiPolygon; never written back to campus data. */
  bounds: readonly [west: number, south: number, east: number, north: number];
  widthMeters: number;
  heightMeters: number;
};

/** Local metric dimensions retain the real relative size of the three campus buildings. */
export function measureLandmarkFootprint(geometry: unknown): LandmarkFootprint | null {
  const value = geometry as { type?: string; coordinates?: unknown } | null;
  if (!value || !["Polygon", "MultiPolygon"].includes(value.type ?? "")) return null;
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const visit = (coordinates: unknown) => {
    if (!Array.isArray(coordinates)) return;
    if (typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
      const [lng, lat] = coordinates;
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
      west = Math.min(west, lng); east = Math.max(east, lng);
      south = Math.min(south, lat); north = Math.max(north, lat);
    } else coordinates.forEach(visit);
  };
  visit(value.coordinates);
  if (!(east > west && north > south)) return null;
  const radians = Math.PI / 180;
  return {
    bounds: [west, south, east, north],
    widthMeters: (east - west) * radians * 6378137 * Math.cos((south + north) * radians / 2),
    heightMeters: (north - south) * radians * 6378137,
  };
}

/** Projected CSS pixels, not device pixels. Zoom appears only in the layer's root interpolate.
 * All bound buildings share each stop's scale adjustment, so viewport caps preserve their
 * relative footprint sizes. A group minimum improves legibility only while the cap permits it.
 */
export function landmarkImageScaleStops(
  asset: LandmarkV11Asset,
  footprint: LandmarkFootprint,
  view: { zoom: number; viewportWidth: number; project: (point: LandmarkPoint) => { x: number; y: number } },
  group: readonly Pick<BoundLandmark, "asset" | "footprint">[] = [{ asset, footprint }],
): number[] {
  const widthAtMinZoom = (item: Pick<BoundLandmark, "asset" | "footprint">) => {
    const [west, south, east, north] = item.footprint.bounds;
    const corners = [[west, south], [west, north], [east, south], [east, north]] as const;
    const projectedX = corners.map((point) => view.project(point).x);
    return (Math.max(...projectedX) - Math.min(...projectedX))
      * 2 ** (LANDMARK_V11_MIN_ZOOM - view.zoom) * item.asset.footprintScale;
  };
  const ownWidth = widthAtMinZoom({ asset, footprint });
  const groupWidths = [...group.map(widthAtMinZoom), ownWidth];
  const largest = Math.max(...groupWidths);
  const smallest = Math.min(...groupWidths);
  const maximum = Math.min(520, Math.max(1, view.viewportWidth) * 0.72);
  const minimum = Math.min(120, maximum);
  const logicalImageWidth = asset.width / asset.pixelRatio;
  return LANDMARK_ZOOM_STOPS.map((zoom) => {
    const zoomScale = 2 ** (zoom - LANDMARK_V11_MIN_ZOOM);
    const adjustment = Math.min(maximum / (largest * zoomScale), Math.max(1, minimum / (smallest * zoomScale)));
    return ownWidth * zoomScale * adjustment / logicalImageWidth;
  });
}

function pointInsideBuilding(point: LandmarkPoint, geometry: unknown): boolean {
  if (!geometry || typeof geometry !== "object") return false;
  const value = geometry as { type?: string; coordinates?: unknown };
  if (!Array.isArray(value.coordinates)) return false;
  const polygons = value.type === "Polygon" ? [value.coordinates]
    : value.type === "MultiPolygon" ? value.coordinates : [];
  return polygons.some((polygon) => {
    if (!Array.isArray(polygon) || !Array.isArray(polygon[0])) return false;
    const rings = polygon as [number, number][][];
    return pointInPolygon([...point], rings[0])
      && !rings.slice(1).some((ring) => pointInPolygon([...point], ring));
  });
}

function pointCoordinates(geometry: unknown): [number, number] | null {
  const value = geometry as { type?: string; coordinates?: unknown } | null;
  const coordinates = value?.coordinates;
  return value?.type === "Point" && Array.isArray(coordinates) && coordinates.length >= 2
    && Number.isFinite(coordinates[0]) && Number.isFinite(coordinates[1])
    ? [Number(coordinates[0]), Number(coordinates[1])] : null;
}

/** Resolve an existing navigation point by its building binding, never by an array index.
 * East9's existing destination is outside its footprint. It is deliberately preserved here;
 * the artwork's checked interior point and visual ground anchor do not redefine routing.
 */
export function bindLandmarkAssets(
  buildings: LandmarkDataCollection,
  places: LandmarkDataCollection,
  assets: readonly LandmarkV11Asset[] = LANDMARK_V11_ASSETS,
): BoundLandmark[] {
  const result: BoundLandmark[] = [];
  for (const asset of assets) {
    const building = buildings.features.find((feature) => feature.properties?.id === asset.buildingId);
    if (!building || !pointInsideBuilding(asset.displayAnchor, building.geometry)) continue;
    const footprint = measureLandmarkFootprint(building.geometry);
    if (!footprint) continue;
    const properties = building.properties ?? {};
    const place = places.features.find((feature) => feature.properties?.dupOfBuilding === asset.buildingId
      && pointCoordinates(feature.geometry));
    const navigationPoint = place && pointCoordinates(place.geometry);
    if (!place || !navigationPoint) continue;
    const nav = place.properties ?? {};
    result.push({
      asset, footprint,
      feature: {
        type: "Feature", id: asset.id,
        geometry: { type: "Point", coordinates: [...asset.displayAnchor] },
        properties: {
          id: nav.id, buildingId: asset.buildingId, landmarkId: asset.id,
          name: String(properties.name || nav.name || asset.name),
          category: String(properties.category || nav.category || "other"),
          note: nav.note ?? properties.note ?? "", source: nav.source ?? properties.source ?? "",
          ...(properties.tags ? { tags: properties.tags } : {}),
          navLng: navigationPoint[0], navLat: navigationPoint[1],
          imageId: asset.imageId,
          footprintWidthMeters: footprint.widthMeters, footprintHeightMeters: footprint.heightMeters,
        },
      },
    });
  }
  return result;
}

export function createLandmarkLayer(): SymbolLayerSpecification {
  return {
    id: LANDMARK_BASE_LAYER_ID, source: LANDMARK_SOURCE_ID, type: "symbol", minzoom: LANDMARK_V11_MIN_ZOOM,
    layout: {
      "icon-image": ["get", "imageId"],
      // Primitive properties survive the GeoJSON worker's MVT encoding used by hit queries.
      "icon-size": ["interpolate", ["exponential", 2], ["zoom"],
        ...LANDMARK_ZOOM_STOPS.flatMap((zoom, index) => [zoom, ["get", LANDMARK_SCALE_PROPERTIES[index]]])] as never,
      "icon-anchor": "center",
      "icon-offset": ["match", ["get", "landmarkId"], ...LANDMARK_V11_ASSETS.flatMap((asset) => [
        asset.id, ["literal", [
          (0.5 - asset.groundAnchorUV[0]) * asset.width / asset.pixelRatio,
          (0.5 - asset.groundAnchorUV[1]) * asset.height / asset.pixelRatio,
        ]],
      ]), ["literal", [0, 0]]] as never,
      // Names, POIs and original navigation layers keep their placement above the bounded art.
      "icon-allow-overlap": true, "icon-ignore-placement": true,
      "icon-pitch-alignment": "viewport", "icon-rotation-alignment": "viewport",
    },
    paint: { "icon-opacity": 1 },
  };
}

export type LandmarkVisibility = {
  buildingVisible: boolean;
  buildingCategory: string | null;
  devUnnamed: boolean;
};

type LandmarkMap = Pick<MapLibreMap, "getZoom" | "getBounds" | "getCanvas" | "project" | "hasImage" | "loadImage" | "addImage"
  | "getSource" | "addSource" | "getLayer" | "addLayer" | "getStyle" | "setFilter" | "setLayoutProperty" | "on" | "off">;

/** One controller per existing style installation. No second lifecycle manager is introduced.
 * Large originals are requested only while their anchor is near the visible viewport at 17.5+.
 * The original polygons and navigation destinations are never written or replaced.
 */
export function installLandmarkLayer(map: LandmarkMap, options: {
  buildings: LandmarkDataCollection;
  places: LandmarkDataCollection;
  isCurrent: () => boolean;
  signal?: AbortSignal;
  /** Restore active filters before the first viewport refresh can request an image. */
  initialState?: Partial<LandmarkVisibility>;
}): { sync: (state?: Partial<LandmarkVisibility>) => void; dispose: () => void } {
  let disposed = false;
  let state: LandmarkVisibility = {
    buildingVisible: true, buildingCategory: null, devUnnamed: false, ...options.initialState,
  };
  const bindings = bindLandmarkAssets(options.buildings, options.places);
  const pending = new Set<string>();
  const failed = new Set<string>();
  const isCurrent = () => !disposed && options.isCurrent() && !options.signal?.aborted;
  const empty = (): LandmarkFeatureCollection => ({ type: "FeatureCollection", features: [] });

  if (isCurrent()) {
    if (!map.getSource(LANDMARK_SOURCE_ID)) map.addSource(LANDMARK_SOURCE_ID, { type: "geojson", data: empty() });
    if (!map.getLayer(LANDMARK_BASE_LAYER_ID)) {
      // Pick the first actual drawing position; either roads or building labels can appear
      // first after a style restoration. Routes and endpoint markers stay above both.
      const before = map.getStyle().layers.find((layer) => layer.id.startsWith("buildings-label")
        || layer.id === "art-ways-edge" || layer.id === "ways-ride" || layer.id === "ways-foot" || layer.id === "route-casing")?.id;
      map.addLayer(createLandmarkLayer(), before);
    }
  }
  const installedSource = map.getSource(LANDMARK_SOURCE_ID);
  const installedLayer = map.getLayer(LANDMARK_BASE_LAYER_ID);

  const syncBuildingDecorations = (displayed: readonly BoundLandmark[]) => {
    // Rebuild from the same canonical filter as syncPixelTextures, never from getFilter:
    // its category/unnamed replay must not accumulate old landmark exclusions.
    const base = withUnnamedOnly(buildingFillFilter(state.buildingCategory as Category | null), state.devUnnamed) as ["all", ...ExpressionSpecification[]];
    const filter: FilterSpecification = displayed.length ? ["all", base,
      ["!", ["in", ["get", "id"], ["literal", displayed.map(({ asset }) => asset.buildingId)]]],
    ] : base;
    for (const id of PIXEL_BUILDING_LAYER_IDS) {
      if (map.getLayer(id)) map.setFilter(id, filter);
    }
  };

  const eligible = (binding: BoundLandmark) => state.buildingVisible && !state.devUnnamed
    && (!state.buildingCategory || binding.feature.properties?.category === state.buildingCategory);
  const nearViewport = (asset: LandmarkV11Asset) => {
    const bounds = map.getBounds();
    const padLng = (bounds.getEast() - bounds.getWest()) * 0.15;
    const padLat = (bounds.getNorth() - bounds.getSouth()) * 0.15;
    return asset.displayAnchor[0] >= bounds.getWest() - padLng && asset.displayAnchor[0] <= bounds.getEast() + padLng
      && asset.displayAnchor[1] >= bounds.getSouth() - padLat && asset.displayAnchor[1] <= bounds.getNorth() + padLat;
  };
  const inView = () => landmarkVisibleAtZoom(map.getZoom(), LANDMARK_V11_MIN_ZOOM)
    ? bindings.filter((binding) => eligible(binding) && nearViewport(binding.asset)) : [];
  const render = () => {
    if (!isCurrent()) return;
    const source = map.getSource(LANDMARK_SOURCE_ID) as GeoJSONSource | undefined;
    const displayed = source && map.getLayer(LANDMARK_BASE_LAYER_ID)
      ? inView().filter(({ asset }) => map.hasImage(asset.imageId)) : [];
    source?.setData({ type: "FeatureCollection", features: displayed.map(({ asset, feature, footprint }) => {
        const scales = landmarkImageScaleStops(asset, footprint, {
          zoom: map.getZoom(), viewportWidth: map.getCanvas().clientWidth, project: (point) => map.project([...point]),
        }, bindings);
        return {
          ...feature,
          properties: { ...feature.properties, ...Object.fromEntries(LANDMARK_SCALE_PROPERTIES.map((key, index) => [key, scales[index]])) },
        };
      }) });
    if (map.getLayer(LANDMARK_BASE_LAYER_ID)) {
      map.setLayoutProperty(LANDMARK_BASE_LAYER_ID, "visibility", state.buildingVisible && !state.devUnnamed ? "visible" : "none");
    }
    // Only the three decorative overlays yield to a ready, displayed sprite. The
    // original fill, outline, source geometry and navigation hit path remain intact.
    syncBuildingDecorations(displayed);
  };
  const refresh = () => {
    if (!isCurrent()) return;
    render();
    for (const { asset } of inView()) {
      if (map.hasImage(asset.imageId) || pending.has(asset.imageId) || failed.has(asset.imageId)) continue;
      pending.add(asset.imageId);
      void (async () => {
        try {
          const image = await map.loadImage(asset.url);
          if (!isCurrent()) return;
          if (image.data.width !== asset.width || image.data.height !== asset.height) {
            failed.add(asset.imageId);
            return;
          }
          if (!map.hasImage(asset.imageId)) map.addImage(asset.imageId, image.data, { pixelRatio: asset.pixelRatio, sdf: false });
          render();
        } catch {
          // A failed image leaves the existing polygon, label and building click path intact.
          if (isCurrent()) failed.add(asset.imageId);
        } finally {
          pending.delete(asset.imageId);
        }
      })();
    }
  };
  const dispose = () => {
    if (disposed) return;
    const ownsCurrentStyle = options.isCurrent() && installedSource && installedLayer
      && map.getSource(LANDMARK_SOURCE_ID) === installedSource && map.getLayer(LANDMARK_BASE_LAYER_ID) === installedLayer;
    disposed = true;
    map.off("zoomend", refresh);
    map.off("moveend", refresh);
    map.off("resize", refresh);
    options.signal?.removeEventListener("abort", dispose);
    if (ownsCurrentStyle) {
      (installedSource as GeoJSONSource).setData(empty());
      map.setLayoutProperty(LANDMARK_BASE_LAYER_ID, "visibility", "none");
      syncBuildingDecorations([]);
    }
  };
  if (isCurrent()) {
    map.on("zoomend", refresh);
    map.on("moveend", refresh);
    map.on("resize", refresh);
    options.signal?.addEventListener("abort", dispose, { once: true });
    refresh();
  }
  return {
    sync(next) { if (!isCurrent()) return; state = { ...state, ...next }; refresh(); },
    dispose,
  };
}
