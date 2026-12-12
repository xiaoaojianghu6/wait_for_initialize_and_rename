import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { colors } from "@/styles/tokens";
import { applyPixelPalette, pixelPaintForLayer, pixelLayoutForLayer, PIXEL_PALETTE } from "./palette";
import { CAMPUS_LAYERS, ROUTE_LAYERS } from "@/map/layers/registry";

const require = createRequire(import.meta.url);
const maplibreRequire = createRequire(require.resolve("maplibre-gl"));
const { validateStyleMin } = maplibreRequire("@maplibre/maplibre-gl-style-spec");

/** Representative metadata fetched from the production Positron style. */
function baseLayer(
  id: string,
  type: "fill" | "line" | "symbol",
  sourceLayer: string,
): Extract<LayerSpecification, { type: "fill" | "line" | "symbol" }> {
  return { id, type, source: "openmaptiles", "source-layer": sourceLayer };
}

test("pixel environment colors are generated tokens and separate water, grass and roads", () => {
  const tokens = new Set<string>(Object.values(colors));
  for (const color of Object.values(PIXEL_PALETTE)) assert.ok(tokens.has(color));
  assert.notEqual(PIXEL_PALETTE.ground, PIXEL_PALETTE.water);
  assert.notEqual(PIXEL_PALETTE.park, PIXEL_PALETTE.wood);
  assert.notEqual(PIXEL_PALETTE.roadMain, PIXEL_PALETTE.roadMinor);
  assert.notEqual(PIXEL_PALETTE.roadMinor, PIXEL_PALETTE.roadPath);
  assert.notEqual(PIXEL_PALETTE.outside, PIXEL_PALETTE.ground);
  assert.ok(!new Set<string>(Object.values(PIXEL_PALETTE)).has(colors.primary));
});

test("verified Positron metadata maps background, vegetation, water and outside mask", () => {
  const layers: [LayerSpecification, string, string][] = [
    [{ id: "background", type: "background" }, "background-color", PIXEL_PALETTE.ground],
    [baseLayer("park", "fill", "park"), "fill-color", PIXEL_PALETTE.park],
    [baseLayer("landcover_wood", "fill", "landcover"), "fill-color", PIXEL_PALETTE.wood],
    [baseLayer("landuse_residential", "fill", "landuse"), "fill-color", PIXEL_PALETTE.residential],
    [baseLayer("water", "fill", "water"), "fill-color", PIXEL_PALETTE.water],
    [baseLayer("waterway", "line", "waterway"), "line-color", PIXEL_PALETTE.waterLine],
    [{ id: "mask-fill", type: "fill", source: "mask" }, "fill-color", PIXEL_PALETTE.outside],
  ];
  for (const [layer, property, color] of layers) {
    assert.equal(pixelPaintForLayer(layer)?.[property], color, layer.id);
  }
});

test("name alone never repaints unrelated sources or replaced layer types", () => {
  const variants: LayerSpecification[] = [
    { ...baseLayer("park", "fill", "park"), source: "user-data" },
    baseLayer("park", "line", "park"),
    baseLayer("park", "fill", "landcover"),
    { id: "water", type: "fill", source: "openmaptiles" },
    { id: "mask-fill", type: "fill", source: "campus" },
    baseLayer("my-highway_major_inner", "line", "transportation"),
    baseLayer("railway", "line", "transportation"),
    baseLayer("landcover_glacier", "fill", "landcover"),
    { id: "route-line", type: "line", source: "route" },
    { id: "pois-circle", type: "circle", source: "pois" },
  ];
  for (const layer of variants) {
    assert.equal(pixelPaintForLayer(layer), null, layer.id);
    assert.equal(pixelLayoutForLayer(layer), null, layer.id);
  }
});

test("road hierarchy keeps major casing, minor roads and footpaths distinct", () => {
  const main = pixelPaintForLayer(baseLayer("highway_major_inner", "line", "transportation"));
  const casing = pixelPaintForLayer(baseLayer("highway_major_casing", "line", "transportation"));
  const minor = pixelPaintForLayer(baseLayer("highway_minor", "line", "transportation"));
  const path = pixelPaintForLayer(baseLayer("highway_path", "line", "transportation"));
  assert.equal(main?.["line-color"], PIXEL_PALETTE.roadMain);
  assert.equal(casing?.["line-color"], PIXEL_PALETTE.roadOutline);
  assert.equal(new Set([main?.["line-color"], casing?.["line-color"], minor?.["line-color"], path?.["line-color"]]).size, 4);
  assert.deepEqual(Object.keys(path ?? {}), ["line-color"]);
  for (const id of ["highway_major_inner", "highway_major_casing", "highway_minor", "highway_path"]) {
    assert.deepEqual(pixelLayoutForLayer(baseLayer(id, "line", "transportation")), { "line-cap": "butt", "line-join": "bevel" });
  }
});

test("palette application and style reload preserve sources, geometry, filters and route paint", () => {
  const style: StyleSpecification = {
    version: 8,
    sources: {
      openmaptiles: { type: "vector", tiles: ["https://example.test/{z}/{x}/{y}.pbf"] },
      route: { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[114.41, 30.51], [114.42, 30.52]] } } },
    },
    layers: [
      { id: "background", type: "background" },
      { ...baseLayer("highway_path", "line", "transportation"), filter: ["==", ["get", "class"], "path"], paint: { "line-width": 4, "line-dasharray": [2, 2] } } as LayerSpecification,
      { id: "route-line", type: "line", source: "route", paint: { "line-color": colors.primary, "line-width": 5 } },
      { id: "route-casing", type: "line", source: "route", paint: { "line-color": colors.primary_fg, "line-width": 9 } },
      { id: "buildings-label", type: "symbol", source: "route", layout: { "text-field": "中文楼名", "text-size": 14 } },
    ],
  };
  const before = JSON.stringify(style);
  const state = new Map<string, unknown>();
  const map = {
    getStyle: () => style,
    setPaintProperty: (id: string, property: string, value: unknown) => {
      state.set(`${id}/${property}`, value);
      return map;
    },
    setLayoutProperty: (id: string, property: string, value: unknown) => {
      state.set(`${id}/layout/${property}`, value);
      return map;
    },
  };
  assert.deepEqual(applyPixelPalette(map as Parameters<typeof applyPixelPalette>[0]), ["background", "highway_path"]);
  const first = [...state];
  assert.deepEqual(applyPixelPalette(map as Parameters<typeof applyPixelPalette>[0]), ["background", "highway_path"]);
  assert.deepEqual([...state], first);
  assert.equal(JSON.stringify(style), before);
  assert.ok(![...state.keys()].some((key) => key.startsWith("route-line/")));
  assert.ok(![...state.keys()].some((key) => key.startsWith("route-casing/") || key.startsWith("buildings-label/")));
  assert.ok(![...state.keys()].some((key) => key.endsWith("line-width") || key.endsWith("line-dasharray")));
  state.clear(); // A replacement style has no previous paint overrides.
  applyPixelPalette(map as Parameters<typeof applyPixelPalette>[0]);
  assert.deepEqual([...state], first);
});

test("hard geographic fills and integer campus edges keep routes, labels and dashed walking distinction", () => {
  for (const [id, sourceLayer] of [["park", "park"], ["water", "water"], ["landcover_wood", "landcover"], ["landuse_residential", "landuse"]]) {
    assert.equal(pixelPaintForLayer(baseLayer(id, "fill", sourceLayer))?.["fill-antialias"], false);
  }
  const buildings = CAMPUS_LAYERS.find((group) => group.id === "buildings")!.layers;
  const fill = buildings.find((layer) => layer.id === "buildings-fill");
  const outline = buildings.find((layer) => layer.id === "buildings-outline");
  assert.ok(fill?.type === "fill" && outline?.type === "line");
  assert.equal(fill.paint?.["fill-antialias"], false);
  assert.equal(fill.paint?.["fill-opacity"], 1);
  assert.equal((outline.paint?.["line-width"] as unknown[])[0], "step");
  assert.equal(outline.layout?.["line-join"], "miter");
  const ways = CAMPUS_LAYERS.find((group) => group.id === "ways")!.layers;
  for (const way of ways) {
    assert.ok(way.type === "line");
    assert.equal(way.source, "ways");
    assert.equal((way.paint?.["line-width"] as unknown[])[0], "step");
    assert.deepEqual(way.layout, { "line-cap": "butt", "line-join": "bevel" });
  }
  const foot = ways.find((layer) => layer.id === "ways-foot");
  assert.ok(foot?.type === "line");
  assert.deepEqual(foot.paint?.["line-dasharray"], [2, 2]);
  for (const layer of [...ROUTE_LAYERS, ...buildings.filter((layer) => layer.type === "symbol")]) {
    assert.equal(pixelPaintForLayer(layer), null, layer.id);
    assert.equal(pixelLayoutForLayer(layer), null, layer.id);
  }
});

test("coarse materials, hard road joins and actual campus styles pass the real MapLibre validator", () => {
  const geojson = { type: "geojson", data: { type: "FeatureCollection", features: [] } } as const;
  const style: StyleSpecification = {
    version: 8,
    glyphs: "https://example.test/fonts/{fontstack}/{range}.pbf",
    sources: {
      openmaptiles: { type: "vector", tiles: ["https://example.test/{z}/{x}/{y}.pbf"] },
      ...Object.fromEntries([...CAMPUS_LAYERS.map((group) => group.id), "route"].map((id) => [id, structuredClone(geojson)])),
    },
    layers: [
      baseLayer("park", "fill", "park"), baseLayer("water", "fill", "water"),
      baseLayer("highway_path", "line", "transportation"),
      ...structuredClone(CAMPUS_LAYERS.flatMap((group) => group.layers)), ...structuredClone(ROUTE_LAYERS),
    ],
  };
  for (const layer of style.layers) {
    const paint = pixelPaintForLayer(layer);
    if (paint) Object.assign(layer, { paint: { ...("paint" in layer ? layer.paint : {}), ...paint } });
    const layout = pixelLayoutForLayer(layer);
    if (layout) Object.assign(layer, { layout: { ...("layout" in layer ? layer.layout : {}), ...layout } });
  }
  const errors = validateStyleMin(style);
  assert.deepEqual(errors.map((error: { message: string }) => error.message), []);
});
