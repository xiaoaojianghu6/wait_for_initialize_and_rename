import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { FillLayerSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { CAMPUS_OUTLINE_ID } from "@/map/layers/filters";
import { colors } from "@/styles/tokens";
import {
  installPixelTextures, syncPixelTextures, pixelTileRgba, pixelTileSvg,
  PIXEL_TILES, PIXEL_BUILDING_LAYER_IDS, PIXEL_MATERIAL_GRID, type PixelTileName,
} from "./pixel-textures";

const require = createRequire(import.meta.url);
const maplibreRequire = createRequire(require.resolve("maplibre-gl"));
const { validateStyleMin, featureFilter, expression } = maplibreRequire("@maplibre/maplibre-gl-style-spec");

function styleFixture(): StyleSpecification {
  const geojson = { type: "geojson", data: { type: "FeatureCollection", features: [] } } as const;
  return {
    version: 8,
    sources: {
      openmaptiles: { type: "vector", tiles: ["https://example.test/{z}/{x}/{y}.pbf"] },
      buildings: structuredClone(geojson), ways: structuredClone(geojson),
      mask: structuredClone(geojson), route: structuredClone(geojson),
    },
    layers: [
      { id: "background", type: "background" },
      { id: "park", type: "fill", source: "openmaptiles", "source-layer": "park", minzoom: 9, maxzoom: 20, filter: ["==", ["get", "class"], "public_park"] },
      { id: "landcover_wood", type: "fill", source: "openmaptiles", "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"] },
      { id: "water", type: "fill", source: "openmaptiles", "source-layer": "water" },
      { id: "highway_minor", type: "line", source: "openmaptiles", "source-layer": "transportation" },
      { id: "buildings-fill", type: "fill", source: "buildings" },
      { id: "buildings-outline", type: "line", source: "buildings" },
      { id: "buildings-label-1", type: "symbol", source: "buildings" },
      { id: "ways-ride", type: "line", source: "ways", filter: ["==", ["get", "ride"], true] },
      { id: "mask-fill", type: "fill", source: "mask" },
      { id: "route-casing", type: "line", source: "route" },
      { id: "route-line", type: "line", source: "route" },
    ],
  };
}

function fixture(initial = styleFixture()) {
  let style = initial;
  const images = new Set<string>();
  const imageCalls: { id: string; options: unknown; data: { width: number; height: number; data: Uint8Array } }[] = [];
  const getLayer = (id: string) => style.layers.find((layer) => layer.id === id);
  const fake = {
    getStyle: () => style,
    getLayer,
    getSource: (id: string) => style.sources[id],
    hasImage: (id: string) => images.has(id),
    addImage: (id: string, data: { width: number; height: number; data: Uint8Array }, options: unknown) => {
      assert.ok(!images.has(id), `Duplicate image ${id}`);
      images.add(id);
      imageCalls.push({ id, options, data });
    },
    addLayer: (layer: LayerSpecification, before?: string) => {
      assert.ok(!getLayer(layer.id), `Duplicate layer ${layer.id}`);
      const index = before ? style.layers.findIndex((v) => v.id === before) : style.layers.length;
      assert.ok(index >= 0, `Missing insertion target ${before}`);
      style.layers.splice(index, 0, layer);
    },
    setFilter: (id: string, filter: unknown) => {
      Object.assign(getLayer(id)!, { filter });
    },
    setLayoutProperty: (id: string, property: string, value: unknown) => {
      const layer = getLayer(id)!;
      Object.assign(layer, { layout: { ...("layout" in layer ? layer.layout : {}), [property]: value } });
    },
  };
  return {
    map: fake as unknown as Parameters<typeof installPixelTextures>[0], imageCalls, getLayer,
    style: () => style,
    replaceStyle() { style = styleFixture(); images.clear(); },
  };
}

const polygon = (properties: Record<string, unknown>) => ({
  type: "Feature", properties,
  geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
});

test("transparent 32px tiles keep crisp alpha, readable coverage and seamless wrapped marks", () => {
  for (const name of Object.keys(PIXEL_TILES) as PixelTileName[]) {
    const tile = pixelTileRgba(name);
    assert.equal(tile.width, 32);
    assert.equal(tile.height, 32);
    assert.equal(tile.data.length, 32 * 32 * 4);
    const alpha = [...tile.data].filter((_, i) => i % 4 === 3);
    assert.deepEqual([...new Set(alpha)].sort(), [0, 255]);
    const coverage = alpha.filter(Boolean).length / alpha.length;
    // Material blocks must be visible while most of the real category/terrain fill remains.
    assert.ok(coverage >= 0.2 && coverage <= 0.4, `${name}: ${coverage}`);
  }
  const water = pixelTileRgba("water").data;
  const pixel = (x: number) => [...water.slice((28 * 32 + x) * 4, (28 * 32 + x) * 4 + 4)];
  assert.deepEqual(pixel(31), pixel(0));
  assert.equal(pixel(0)[3], 255);
});

test("production SVG tiles are generated from the same colored rectangles as RGBA", () => {
  for (const name of Object.keys(PIXEL_TILES) as PixelTileName[]) {
    const actual = readFileSync(`public/assets/hustmap/textures/${name}.svg`, "utf8");
    assert.equal(actual, pixelTileSvg(name));
    assert.ok(actual.includes('shape-rendering="crispEdges"'));
    assert.ok(!actual.includes("<image"));
  }
});

test("wood crowns use four existing colors with dark stepped edges and transparent ground gaps", () => {
  const wood = pixelTileRgba("wood");
  const rgba = (token: keyof typeof colors) => [...colors[token].match(/\d+/g)!.map(Number), 255].join(",");
  const visibleColors = new Set<string>();
  for (let offset = 0; offset < wood.data.length; offset += 4) {
    if (wood.data[offset + 3]) visibleColors.add([...wood.data.slice(offset, offset + 4)].join(","));
  }
  assert.deepEqual([...visibleColors].sort(),
    ["map_wood", "map_grass_pixel", "map_grass_light", "map_shadow"].map((token) => rgba(token as keyof typeof colors)).sort());
  const pixel = (x: number, y: number) => [...wood.data.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
  assert.equal(pixel(20, 0)[3], 0, "Unpainted gaps retain the geographic woodland base");
  assert.deepEqual(pixel(31, 24), pixel(0, 24), "A crown crossing the tile boundary wraps without a seam");
  assert.equal(pixel(0, 24)[3], 255);
  assert.notDeepEqual(wood.data, pixelTileRgba("grass").data, "Wood must have distinct canopy depth from park grass");
});

test("materials use solid 4px cells and large stepped roof light/shade instead of fine hatching", () => {
  assert.equal(PIXEL_MATERIAL_GRID, 4);
  for (const name of Object.keys(PIXEL_TILES) as PixelTileName[]) {
    const { data, width } = pixelTileRgba(name);
    const pixel = (x: number, y: number) => [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];
    for (let y = 0; y < width; y += PIXEL_MATERIAL_GRID) {
      for (let x = 0; x < width; x += PIXEL_MATERIAL_GRID) {
        for (let dy = 0; dy < PIXEL_MATERIAL_GRID; dy++) {
          for (let dx = 0; dx < PIXEL_MATERIAL_GRID; dx++) {
            assert.deepEqual(pixel(x, y), pixel(x + dx, y + dy), `${name}: ${x},${y}`);
          }
        }
      }
    }
  }
  const roof = pixelTileRgba("building");
  const rgba = (token: keyof typeof colors) => [...colors[token].match(/\d+/g)!.map(Number), 255];
  const pixel = (x: number, y: number) => [...roof.data.slice((y * roof.width + x) * 4, (y * roof.width + x) * 4 + 4)];
  for (const offset of [0, 16]) {
    assert.deepEqual(pixel(offset, offset), rgba("map_roof_light"));
    assert.deepEqual(pixel(offset + 12, offset + 12), rgba("map_roof_ink"));
    assert.equal(pixel(offset + 8, offset + 8)[3], 0, "Roof center must retain its category fill");
  }
});

test("installed layers pass MapLibre's real style validator and preserve route/terrain sources", () => {
  const f = fixture();
  const original = structuredClone(f.style());
  installPixelTextures(f.map);
  const errors = validateStyleMin(f.style());
  assert.deepEqual(errors.map((v: { message: string }) => v.message), []);
  assert.deepEqual(f.style().sources, original.sources);
  for (const id of ["park", "landcover_wood", "water", "highway_minor", "mask-fill", "route-line", "route-casing"]) {
    assert.deepEqual(f.getLayer(id), original.layers.find((v) => v.id === id));
  }
  for (const { id, options, data } of f.imageCalls) {
    assert.ok(id.startsWith("art-pattern-"));
    assert.deepEqual(options, { pixelRatio: 1, sdf: false });
    assert.equal(data.width, 32);
  }
});

test("terrain overlay preserves geographic filter/zoom and remains below roads and mask", () => {
  const f = fixture();
  const wood = f.getLayer("landcover_wood") as FillLayerSpecification;
  wood.layout = { visibility: "none" };
  installPixelTextures(f.map);
  const ids = f.style().layers.map((v) => v.id);
  const terrain = f.getLayer("art-pixel-park") as FillLayerSpecification;
  const base = f.getLayer("park") as FillLayerSpecification;
  assert.deepEqual(terrain.filter, base.filter);
  assert.equal(terrain.minzoom, base.minzoom);
  assert.equal(terrain.maxzoom, base.maxzoom);
  assert.equal(ids.indexOf(terrain.id), ids.indexOf(base.id) + 1);
  assert.deepEqual(f.getLayer("art-pixel-landcover_wood")?.layout, { visibility: "none" });
  for (const id of ["art-pixel-park", "art-pixel-water", "art-pixel-landcover_wood"]) {
    assert.ok(ids.indexOf(id) < ids.indexOf("highway_minor"));
    assert.ok(ids.indexOf(id) < ids.indexOf("mask-fill"));
  }
  assert.ok(ids.indexOf("art-building-shadow") < ids.indexOf("buildings-fill"));
  assert.ok(ids.indexOf("art-building-wall") < ids.indexOf("buildings-fill"));
  assert.ok(ids.indexOf("art-building-roof") < ids.indexOf("buildings-outline"));
  assert.ok(ids.indexOf("art-ways-edge") < ids.indexOf("ways-ride"));
  assert.ok(ids.indexOf("art-building-roof") < ids.indexOf("route-casing"));
  for (const id of PIXEL_BUILDING_LAYER_IDS) {
    assert.ok(ids.indexOf(id) < ids.indexOf("ways-ride"));
    assert.ok(ids.indexOf(id) < ids.indexOf("buildings-label-1"));
  }
});

test("canopy pattern is used only on verified woodland, never park grass or athletic fields", () => {
  const style = styleFixture();
  style.layers.splice(3, 0, {
    id: "athletic_field", type: "fill", source: "openmaptiles", "source-layer": "landuse",
    filter: ["in", ["get", "class"], ["literal", ["pitch", "athletic_track"]]],
  });
  const f = fixture(style);
  const original = structuredClone(style);
  installPixelTextures(f.map);
  const wood = f.getLayer("art-pixel-landcover_wood") as FillLayerSpecification;
  assert.equal(wood.source, "openmaptiles");
  assert.equal(wood["source-layer"], "landcover");
  assert.deepEqual(wood.filter, (f.getLayer("landcover_wood") as FillLayerSpecification).filter);
  assert.equal(wood.paint?.["fill-pattern"], "art-pattern-wood");
  const woodLayers = f.style().layers.filter((layer) => layer.type === "fill" && layer.paint?.["fill-pattern"] === "art-pattern-wood");
  assert.deepEqual(woodLayers.map((layer) => layer.id), ["art-pixel-landcover_wood"]);
  assert.equal((f.getLayer("art-pixel-park") as FillLayerSpecification).paint?.["fill-pattern"], "art-pattern-grass");
  assert.ok(!f.getLayer("art-pixel-athletic_field"));
  assert.deepEqual(f.getLayer("athletic_field"), original.layers.find((layer) => layer.id === "athletic_field"));
  const matches = featureFilter(wood.filter);
  assert.equal(matches.filter({ zoom: 17 }, polygon({ class: "wood" })), true);
  for (const value of ["grass", "public_park", "pitch", "athletic_track", "water"]) {
    assert.equal(matches.filter({ zoom: 17 }, polygon({ class: value })), false, value);
  }
});

test("missing or over-broad woodland filters cannot paint canopy on grass, sports or unknown classes", () => {
  const filters: FillLayerSpecification["filter"][] = [
    undefined,
    ["in", ["get", "class"], ["literal", ["wood", "grass", "pitch", "athletic_track"]]],
    ["in", "class", "wood", "grass", "pitch", "athletic_track"],
  ];
  for (const filter of filters) {
    const style = styleFixture();
    const base = style.layers.find((layer) => layer.id === "landcover_wood") as FillLayerSpecification;
    if (filter) base.filter = structuredClone(filter);
    else delete base.filter;
    const f = fixture(style);
    installPixelTextures(f.map);
    const wood = f.getLayer("art-pixel-landcover_wood") as FillLayerSpecification;
    assert.deepEqual(wood.filter, filter, "Preserve original legacy/expression filters without guessing a rewrite");
    assert.deepEqual(validateStyleMin(f.style()).map((error: { message: string }) => error.message), []);
    const opacity = expression.createExpression(wood.paint?.["fill-opacity"]);
    assert.equal(opacity.result, "success");
    assert.equal(opacity.value.evaluate({ zoom: 17 }, polygon({ class: "wood" })), 0.9);
    for (const properties of [{}, { class: null }, ...["grass", "public_park", "pitch", "athletic_track", "water"].map((value) => ({ class: value }))]) {
      assert.equal(opacity.value.evaluate({ zoom: 17 }, polygon(properties)), 0, JSON.stringify(properties));
    }
  }
});

test("hard roof depth uses small fixed screen offsets without shifting the source footprint", () => {
  const f = fixture();
  const originalFill = structuredClone(f.getLayer("buildings-fill"));
  const originalOutline = structuredClone(f.getLayer("buildings-outline"));
  installPixelTextures(f.map);
  const shadow = f.getLayer("art-building-shadow") as FillLayerSpecification;
  const wall = f.getLayer("art-building-wall") as FillLayerSpecification;
  const roof = f.getLayer("art-building-roof") as FillLayerSpecification;
  assert.deepEqual(shadow.paint?.["fill-translate"], [4, 6]);
  assert.deepEqual(wall.paint?.["fill-translate"], [2, 3]);
  for (const layer of [shadow, wall]) {
    assert.equal(layer.paint?.["fill-translate-anchor"], "viewport");
    assert.equal(layer.paint?.["fill-antialias"], false);
    assert.ok(Number(layer.paint?.["fill-opacity"]) >= 0.7);
  }
  assert.equal(roof.paint?.["fill-translate"], undefined);
  assert.equal(roof.source, "buildings");
  assert.ok(Number(roof.paint?.["fill-opacity"]) >= 0.6);
  assert.deepEqual(f.getLayer("buildings-fill"), originalFill);
  assert.deepEqual(f.getLayer("buildings-outline"), originalOutline);
  assert.ok(!f.style().layers.some((layer) => layer.type === "fill-extrusion"));
});

test("building texture/shadow exclude ground and campus outline and follow category/unnamed", () => {
  const f = fixture();
  installPixelTextures(f.map);
  const accepts = (id: string, properties: Record<string, unknown>) => {
    const layer = f.getLayer(id) as FillLayerSpecification;
    return featureFilter(layer.filter).filter({ zoom: 17 }, polygon(properties));
  };
  for (const id of PIXEL_BUILDING_LAYER_IDS) {
    assert.equal(accepts(id, { id: "way/1", category: "teaching" }), true);
    assert.equal(accepts(id, { id: "way/1", area: "ground", category: "sports" }), false);
    assert.equal(accepts(id, { id: CAMPUS_OUTLINE_ID, category: "public" }), false);
  }
  syncPixelTextures(f.map, { buildingVisible: true, category: "teaching", devUnnamed: true, waysVisible: true, travel: "walk" });
  for (const id of PIXEL_BUILDING_LAYER_IDS) {
    assert.equal(accepts(id, { id: "way/1", category: "teaching", name: "" }), true);
    assert.equal(accepts(id, { id: "way/1", category: "teaching", name: "东九楼" }), false);
    assert.equal(accepts(id, { id: "way/1", category: "public", name: "" }), false);
    assert.equal(accepts(id, { id: "way/1", area: "ground", category: "teaching" }), false);
  }
});

test("repeated installation is idempotent and style replacement restores every tile/layer", () => {
  const f = fixture();
  installPixelTextures(f.map);
  const installed = structuredClone(f.style());
  installPixelTextures(f.map);
  assert.equal(f.imageCalls.length, 4);
  assert.deepEqual(f.style(), installed);
  syncPixelTextures(f.map, { buildingVisible: false, category: null, devUnnamed: false, waysVisible: true, travel: "bus" });
  for (const id of [...PIXEL_BUILDING_LAYER_IDS, "art-ways-edge"]) assert.equal(f.getLayer(id)?.layout?.visibility, "none");
  syncPixelTextures(f.map, { buildingVisible: true, category: null, devUnnamed: false, waysVisible: true, travel: "ride" });
  for (const id of [...PIXEL_BUILDING_LAYER_IDS, "art-ways-edge"]) assert.equal(f.getLayer(id)?.layout?.visibility, "visible");
  f.replaceStyle();
  installPixelTextures(f.map);
  assert.deepEqual(f.style(), installed);
  assert.equal(f.imageCalls.length, 8);
});

test("unknown/replaced basemap metadata is never patched or given a guessed terrain layer", () => {
  const style = styleFixture();
  const park = style.layers.find((v) => v.id === "park") as FillLayerSpecification;
  park.source = "buildings";
  const wood = style.layers.find((v) => v.id === "landcover_wood") as FillLayerSpecification;
  wood["source-layer"] = "custom_wood";
  const waterIndex = style.layers.findIndex((v) => v.id === "water");
  style.layers[waterIndex] = { id: "water", type: "line", source: "openmaptiles", "source-layer": "water" };
  const before = structuredClone(style.layers.slice(0, 5));
  const f = fixture(style);
  installPixelTextures(f.map);
  assert.ok(!f.style().layers.some((v) => v.id.startsWith("art-pixel-")));
  assert.deepEqual(f.style().layers.slice(0, 5), before);
});
