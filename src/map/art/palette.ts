import type { LayerSpecification, Map as MapLibreMap } from "maplibre-gl";
import { colors } from "@/styles/tokens";

/** Derived from design/tokens/base.tokens.yaml; UI and route colors stay independent. */
export const PIXEL_PALETTE = {
  ground: colors.map_ground,
  park: colors.map_park,
  wood: colors.map_wood,
  residential: colors.map_residential,
  water: colors.map_water,
  waterLine: colors.map_water_line,
  roadMain: colors.map_road_main,
  roadMinor: colors.map_road_minor,
  roadPath: colors.map_road_path,
  roadOutline: colors.map_road_outline,
  roadRide: colors.map_road_ride,
  roadFoot: colors.map_road_foot,
  outside: colors.map_outside,
  label: colors.map_label,
  labelHalo: colors.map_label_halo,
} as const;

type PaintPatch = Record<string, string | boolean>;
type LayoutPatch = { "line-cap": "butt"; "line-join": "bevel" };
type BasemapRule = {
  type: "fill" | "line" | "symbol";
  sourceLayer: string;
  paint: PaintPatch;
  layout?: LayoutPatch;
};

const road = (color: string): BasemapRule => ({
  type: "line",
  sourceLayer: "transportation",
  paint: { "line-color": color },
  layout: { "line-cap": "butt", "line-join": "bevel" },
});
const label = (sourceLayer: string): BasemapRule => ({
  type: "symbol",
  sourceLayer,
  paint: {
    "text-color": PIXEL_PALETTE.label,
    "text-halo-color": PIXEL_PALETTE.labelHalo,
  },
});

/**
 * Verified against https://tiles.openfreemap.org/styles/positron on 2026-12-11.
 * Match ID AND type/source/source-layer so an unrelated/custom layer is never
 * repainted by a name fragment. Existing road filters, widths and dashes survive;
 * only verified road caps/joins become squared and clipped instead of rounded.
 */
const POSITRON_RULES: Record<string, BasemapRule> = {
  park: { type: "fill", sourceLayer: "park", paint: { "fill-color": PIXEL_PALETTE.park, "fill-antialias": false } },
  water: { type: "fill", sourceLayer: "water", paint: { "fill-color": PIXEL_PALETTE.water, "fill-antialias": false } },
  landcover_wood: { type: "fill", sourceLayer: "landcover", paint: { "fill-color": PIXEL_PALETTE.wood, "fill-antialias": false } },
  landuse_residential: { type: "fill", sourceLayer: "landuse", paint: { "fill-color": PIXEL_PALETTE.residential, "fill-antialias": false } },
  waterway: { type: "line", sourceLayer: "waterway", paint: { "line-color": PIXEL_PALETTE.waterLine } },
  road_area_pier: { type: "fill", sourceLayer: "transportation", paint: { "fill-color": PIXEL_PALETTE.roadMain } },
  road_pier: road(PIXEL_PALETTE.roadMain),
  highway_path: road(PIXEL_PALETTE.roadPath),
  highway_minor: road(PIXEL_PALETTE.roadMinor),
  highway_major_casing: road(PIXEL_PALETTE.roadOutline),
  highway_major_inner: road(PIXEL_PALETTE.roadMain),
  highway_major_subtle: road(PIXEL_PALETTE.roadOutline),
  tunnel_motorway_casing: road(PIXEL_PALETTE.roadOutline),
  tunnel_motorway_inner: road(PIXEL_PALETTE.roadMain),
  highway_motorway_casing: road(PIXEL_PALETTE.roadOutline),
  highway_motorway_inner: road(PIXEL_PALETTE.roadMain),
  highway_motorway_subtle: road(PIXEL_PALETTE.roadOutline),
  highway_motorway_bridge_casing: road(PIXEL_PALETTE.roadOutline),
  highway_motorway_bridge_inner: road(PIXEL_PALETTE.roadMain),
  waterway_line_label: label("waterway"),
  water_name_point_label: label("water_name"),
  water_name_line_label: label("water_name"),
  "highway-name-path": label("transportation_name"),
  "highway-name-minor": label("transportation_name"),
  "highway-name-major": label("transportation_name"),
};

function verifiedRule(layer: LayerSpecification): BasemapRule | null {
  const rule = POSITRON_RULES[layer.id];
  if (!rule || layer.type !== rule.type || !("source" in layer) ||
    layer.source !== "openmaptiles" || !("source-layer" in layer) ||
    layer["source-layer"] !== rule.sourceLayer) return null;
  return rule;
}

/** Unknown/replaced basemap layers are deliberately left as supplied. */
export function pixelPaintForLayer(layer: LayerSpecification): PaintPatch | null {
  if (layer.id === "background" && layer.type === "background") {
    return { "background-color": PIXEL_PALETTE.ground };
  }
  if (layer.id === "mask-fill" && layer.type === "fill" && layer.source === "mask") {
    return { "fill-color": PIXEL_PALETTE.outside };
  }
  const rule = verifiedRule(layer);
  return rule ? { ...rule.paint } : null;
}

export function pixelLayoutForLayer(layer: LayerSpecification): LayoutPatch | null {
  const layout = verifiedRule(layer)?.layout;
  return layout ? { ...layout } : null;
}

/** Call after the base style and mask exist, and again after each style.load. */
export function applyPixelPalette(
  map: Pick<MapLibreMap, "getStyle" | "setPaintProperty" | "setLayoutProperty">,
): string[] {
  const applied: string[] = [];
  for (const layer of map.getStyle().layers) {
    const paint = pixelPaintForLayer(layer);
    if (!paint) continue;
    for (const [property, value] of Object.entries(paint)) {
      map.setPaintProperty(layer.id, property, value);
    }
    const layout = pixelLayoutForLayer(layer);
    for (const [property, value] of Object.entries(layout ?? {})) {
      map.setLayoutProperty(layer.id, property, value);
    }
    applied.push(layer.id);
  }
  return applied;
}
