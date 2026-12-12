import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { FilterSpecification } from "maplibre-gl";
import { buildingFillFilter, withUnnamedOnly } from "../layers/filters";
import { LANDMARK_V11_ASSETS } from "./landmark-assets";
import { PIXEL_BUILDING_LAYER_IDS, syncPixelTextures } from "./pixel-textures";
import {
  bindLandmarkAssets, createLandmarkLayer, installLandmarkLayer,
  landmarkImageScaleStops, measureLandmarkFootprint,
  LANDMARK_BASE_LAYER_ID, LANDMARK_SOURCE_ID, LANDMARK_ZOOM_STOPS, type BoundLandmark, type LandmarkDataCollection,
} from "./landmark-layer";

const buildings = JSON.parse(readFileSync(new URL("../../../campus/buildings.json", import.meta.url), "utf8")) as LandmarkDataCollection;
const rawPlaces = JSON.parse(readFileSync(new URL("../../../campus/places.json", import.meta.url), "utf8")) as Record<string, unknown>[];
const places: LandmarkDataCollection = {
  type: "FeatureCollection", features: rawPlaces.map((place) => ({
    properties: place, geometry: { type: "Point", coordinates: [place.lng, place.lat] },
  })),
};
const require = createRequire(import.meta.url);
const maplibreRequire = createRequire(require.resolve("maplibre-gl"));
const { validateStyleMin, createPropertyExpression, latest, featureFilter } = maplibreRequire("@maplibre/maplibre-gl-style-spec");
const { GeoJSONWrapper, fromVectorTileJs, GEOJSON_TILE_LAYER_NAME } = maplibreRequire("@maplibre/vt-pbf");
const { VectorTile } = maplibreRequire("@mapbox/vector-tile");
const Protobuf = maplibreRequire("pbf").default;
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function fakeMap(loader?: (url: string) => Promise<{ data: { width: number; height: number; data: Uint8Array } }>) {
  let zoom = 15.4;
  let viewportWidth = 1200;
  let centre = LANDMARK_V11_ASSETS[0].displayAnchor;
  const images = new Set<string>();
  const requests: string[] = [];
  const imageAdds: { id: string; pixelRatio: number; sdf: boolean }[] = [];
  const layerAdds: { id: string; before?: string }[] = [];
  const filters = new Map<string, FilterSpecification>();
  const filterWrites: { id: string; filter: FilterSpecification }[] = [];
  const layouts = new Map<string, Record<string, unknown>>();
  const listeners = new Map<string, Set<() => void>>();
  let features: BoundLandmark["feature"][] = [];
  const sources = new Map<string, { setData(data: { features: typeof features }): void }>();
  const layers = new Map<string, unknown>([
    ["art-building-shadow", {}], ["art-building-wall", {}], ["buildings-fill", {}],
    ["art-building-roof", {}], ["buildings-outline", {}],
    ["ways-ride", {}], ["buildings-label", {}], ["route-casing", {}],
  ]);
  const map = {
    getZoom: () => zoom,
    getCanvas: () => ({ clientWidth: viewportWidth }),
    project: (point: [number, number]) => ({ x: point[0] / 360 * 512 * 2 ** zoom, y: 0 }),
    getBounds: () => ({
      getWest: () => centre[0] - 0.001, getEast: () => centre[0] + 0.001,
      getSouth: () => centre[1] - 0.001, getNorth: () => centre[1] + 0.001,
    }),
    hasImage: (id: string) => images.has(id),
    loadImage: async (url: string) => {
      requests.push(url);
      if (loader) return loader(url);
      const asset = LANDMARK_V11_ASSETS.find((asset) => asset.url === url)!;
      return { data: { width: asset.width, height: asset.height, data: new Uint8Array(0) } };
    },
    addImage: (id: string, _image: unknown, options: { pixelRatio: number; sdf: boolean }) => {
      images.add(id); imageAdds.push({ id, ...options });
    },
    getSource: (id: string) => sources.get(id),
    addSource: (id: string) => sources.set(id, { setData: (data) => { features = data.features; } }),
    getLayer: (id: string) => layers.get(id),
    addLayer: (layer: { id: string }, before?: string) => { layers.set(layer.id, layer); layerAdds.push({ id: layer.id, before }); },
    getStyle: () => ({ layers: [...layers.keys()].map((id) => ({ id })) }),
    setFilter: (id: string, filter: FilterSpecification) => { filters.set(id, filter); filterWrites.push({ id, filter }); },
    setLayoutProperty: (id: string, key: string, value: unknown) => { layouts.set(id, { ...layouts.get(id), [key]: value }); },
    on: (event: string, listener: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    },
    off: (event: string, listener: () => void) => { listeners.get(event)?.delete(listener); },
  };
  return {
    map: map as unknown as Parameters<typeof installLandmarkLayer>[0], requests, images, imageAdds, layerAdds, sources, layers,
    filters, filterWrites, layouts,
    get features() { return features; }, listeners,
    camera(nextZoom: number, index = 0) {
      zoom = nextZoom; centre = LANDMARK_V11_ASSETS[index].displayAnchor;
      for (const listener of listeners.get("moveend") ?? []) listener();
    },
    panTo(point: readonly [number, number]) {
      centre = point;
      for (const listener of listeners.get("moveend") ?? []) listener();
    },
    resize(width: number) {
      viewportWidth = width;
      for (const listener of listeners.get("resize") ?? []) listener();
    },
  };
}

function decorationAccepts(fake: ReturnType<typeof fakeMap>, properties: Record<string, unknown>): boolean[] {
  return PIXEL_BUILDING_LAYER_IDS.map((id) => {
    const filter = fake.filters.get(id);
    assert.ok(filter, `Expected decoration filter for ${id}`);
    return featureFilter(filter).filter({ zoom: 18 }, { type: "Feature", properties });
  });
}

test("V1.1 uses the three actual transparent PNGs at their reviewed physical dimensions", () => {
  for (const asset of LANDMARK_V11_ASSETS) {
    const png = readFileSync(new URL(`../../../public${asset.url}`, import.meta.url));
    assert.equal(png.readUInt32BE(16), asset.width);
    assert.equal(png.readUInt32BE(20), asset.height);
    assert.equal(png[24], 8);
    assert.equal(png[25], 6, "RGBA with a preserved alpha channel");
    assert.equal(png.byteLength, asset.bytes);
    assert.ok(Number.isFinite(asset.footprintScale) && asset.footprintScale > 0);
  }
});

test("footprints measure the real Polygon/MultiPolygon bounds and reject unusable geometry", () => {
  const polygon = {
    type: "Polygon", coordinates: [[[114, 30], [114.002, 30], [114.002, 30.001], [114, 30.001], [114, 30]]],
  };
  const footprint = measureLandmarkFootprint(polygon);
  assert.ok(footprint);
  assert.deepEqual(footprint.bounds, [114, 30, 114.002, 30.001]);
  assert.ok(footprint.widthMeters > 192 && footprint.widthMeters < 193);
  assert.ok(footprint.heightMeters > 111 && footprint.heightMeters < 112);
  assert.deepEqual(measureLandmarkFootprint({ type: "MultiPolygon", coordinates: [polygon.coordinates] }), footprint);
  for (const geometry of [null, { type: "Point", coordinates: [114, 30] },
    { type: "Polygon", coordinates: [] }, { type: "Polygon", coordinates: [[[114, 30], [114, 30]]] },
    { type: "Polygon", coordinates: [[[NaN, 30], [Infinity, 31]]] }]) {
    assert.equal(measureLandmarkFootprint(geometry), null);
  }
});

test("unclamped landmark widths retain the real footprint proportions independently of image resolution and camera zoom", () => {
  const bound = bindLandmarkAssets(buildings, places);
  const widths = bound.map(({ asset, footprint }) => {
    const stopsAtZoom = (zoom: number) => landmarkImageScaleStops(asset, footprint, {
      zoom, viewportWidth: 2000,
      project: ([lng]) => ({ x: lng / 360 * 512 * 2 ** zoom, y: 0 }),
    }, bound);
    const stops = stopsAtZoom(18);
    const rescaledStops = stopsAtZoom(19.25);
    stops.forEach((scale, index) => assert.ok(Math.abs(scale - rescaledStops[index]) < 1e-8));
    const width = stops[0] * asset.width / asset.pixelRatio;
    const expected = (footprint.bounds[2] - footprint.bounds[0]) / 360 * 512 * 2 ** 17.5 * asset.footprintScale;
    assert.ok(Math.abs(width - expected) < 1e-6);
    const doubleResolution = landmarkImageScaleStops({ ...asset, width: asset.width * 2 }, footprint, {
      zoom: 18, viewportWidth: 2000,
      project: ([lng]) => ({ x: lng / 360 * 512 * 2 ** 18, y: 0 }),
    }, bound);
    assert.ok(Math.abs(doubleResolution[0] * asset.width * 2 / asset.pixelRatio - width) < 1e-6);
    return width;
  });
  // The registry compensates each PNG's different transparent padding to put visible art
  // at ~74% of its footprint. Canvas widths intentionally differ from visible widths.
  const visibleWidths = widths.map((width, index) => width * 0.74 / bound[index].asset.footprintScale);
  assert.ok(visibleWidths[0] > visibleWidths[1] * 1.7, "East9 must retain its larger visible footprint rather than a fixed illustration width");
  assert.ok(visibleWidths[1] > visibleWidths[2] * 1.1);
});

test("360px, 390px and desktop caps preserve all three landmarks' relative footprint sizes at every stop", () => {
  const bound = bindLandmarkAssets(buildings, places);
  for (const viewportWidth of [360, 390, 1200]) {
    const widthsByLandmark = bound.map(({ asset, footprint }) => {
      const scales = landmarkImageScaleStops(asset, footprint, {
        zoom: 18, viewportWidth,
        project: ([lng]) => ({ x: lng / 360 * 512 * 2 ** 18, y: 0 }),
      }, bound);
      assert.equal(scales.length, LANDMARK_ZOOM_STOPS.length);
      const widths = scales.map((scale) => scale * asset.width / asset.pixelRatio);
      assert.ok(widths.every((width) => width > 0 && width <= viewportWidth * 0.72 + 1e-8));
      return widths;
    });
    const cap = Math.min(520, viewportWidth * 0.72);
    assert.ok(Math.abs(widthsByLandmark[0].at(-1)! - cap) < 1e-8);
    for (let index = 0; index < LANDMARK_ZOOM_STOPS.length; index++) {
      const east9 = widthsByLandmark[0][index];
      for (let buildingIndex = 1; buildingIndex < bound.length; buildingIndex++) {
        const first = bound[0], other = bound[buildingIndex];
        const expectedRatio = (first.footprint.bounds[2] - first.footprint.bounds[0]) * first.asset.footprintScale
          / ((other.footprint.bounds[2] - other.footprint.bounds[0]) * other.asset.footprintScale);
        assert.ok(Math.abs(east9 / widthsByLandmark[buildingIndex][index] - expectedRatio) < 1e-6);
        const visibleEast9 = east9 * 0.74 / first.asset.footprintScale;
        const visibleOther = widthsByLandmark[buildingIndex][index] * 0.74 / other.asset.footprintScale;
        const expectedVisibleRatio = (first.footprint.bounds[2] - first.footprint.bounds[0])
          / (other.footprint.bounds[2] - other.footprint.bounds[0]);
        assert.ok(Math.abs(visibleEast9 / visibleOther - expectedVisibleRatio) < 1e-6,
          "transparent padding compensation must retain the actual buildings' visible width ratio even at the cap");
      }
    }
  }
});

test("the common minimum boosts a small group proportionally and yields to narrow viewport caps", () => {
  const bound = bindLandmarkAssets(buildings, places);
  for (const viewportWidth of [1200, 100]) {
    const widths = bound.map(({ asset, footprint }) => landmarkImageScaleStops(asset, footprint, {
      zoom: 18, viewportWidth,
      project: ([lng]) => ({ x: lng / 360 * 512 * 2 ** 18 * 0.1, y: 0 }),
    }, bound)[0] * asset.width / asset.pixelRatio);
    if (viewportWidth === 1200) assert.ok(Math.abs(Math.min(...widths) - 120) < 1e-8);
    else {
      assert.ok(Math.abs(Math.max(...widths) - 72) < 1e-8);
      assert.ok(Math.min(...widths) < 120, "the cap takes priority over a per-building minimum");
    }
    const expectedRatio = (bound[0].footprint.bounds[2] - bound[0].footprint.bounds[0]) * bound[0].asset.footprintScale
      / ((bound[1].footprint.bounds[2] - bound[1].footprint.bounds[0]) * bound[1].asset.footprintScale);
    assert.ok(Math.abs(widths[0] / widths[1] - expectedRatio) < 1e-6);
  }
});

test("stable building bindings keep original navigation data separate from checked interior display points", () => {
  const snapshot = JSON.stringify({ buildings, places });
  const bound = bindLandmarkAssets(buildings, places);
  assert.equal(bound.length, 3);
  for (const { asset, feature } of bound) {
    const original = rawPlaces.find((place) => place.dupOfBuilding === asset.buildingId)!;
    assert.equal(feature.properties.buildingId, asset.buildingId);
    assert.equal(feature.properties.id, original.id);
    assert.equal(feature.properties.navLng, original.lng);
    assert.equal(feature.properties.navLat, original.lat);
    assert.deepEqual(feature.geometry.coordinates, asset.displayAnchor);
    assert.notDeepEqual(feature.geometry.coordinates, [original.lng, original.lat]);
  }
  const reorderedPlaces = { ...places, features: [...places.features].reverse().map((feature) => ({
    ...feature, properties: { ...feature.properties, id: `runtime-${feature.properties?.id}` },
  })) };
  const rebound = bindLandmarkAssets(buildings, reorderedPlaces);
  assert.equal(rebound.length, 3);
  assert.ok(rebound.every(({ feature }) => String(feature.properties.id).startsWith("runtime-")));
  assert.equal(JSON.stringify({ buildings, places }), snapshot, "campus inputs remain read-only");
  assert.deepEqual(bindLandmarkAssets({ ...buildings, features: [] }, places), []);
  assert.deepEqual(bindLandmarkAssets(buildings, places, [{ ...LANDMARK_V11_ASSETS[0], displayAnchor: [0, 0] }]), []);
});

test("the actual landmark symbol layer passes MapLibre validation", () => {
  const layer = createLandmarkLayer();
  const errors = validateStyleMin({ version: 8, sources: { [LANDMARK_SOURCE_ID]: {
    type: "geojson", data: { type: "FeatureCollection", features: [] },
  } }, layers: [layer] });
  assert.deepEqual(errors.map((error: { message: string }) => error.message), []);
  assert.equal(layer.minzoom, 17.5);
  assert.equal(layer.layout?.["icon-ignore-placement"], true);
});

test("numeric scale stops and literal offsets survive both worker layout and MVT hit-query evaluation", async () => {
  const fake = fakeMap();
  fake.resize(360);
  fake.camera(18);
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  await settle();
  const layer = createLandmarkLayer();
  const size = createPropertyExpression(layer.layout?.["icon-size"], latest.layout_symbol["icon-size"]);
  const offset = createPropertyExpression(layer.layout?.["icon-offset"], latest.layout_symbol["icon-offset"]);
  assert.equal(size.result, "success");
  assert.equal(offset.result, "success");
  for (let buildingIndex = 0; buildingIndex < LANDMARK_V11_ASSETS.length; buildingIndex++) {
    fake.camera(18, buildingIndex);
    await settle();
    const feature = fake.features[0];
    assert.ok(feature);
    const asset = LANDMARK_V11_ASSETS[buildingIndex];
    const wrapper = new GeoJSONWrapper([{ type: 1, geometry: [[200, 200]], tags: feature.properties }], { version: 2, extent: 8192 });
    const decoded = new VectorTile(new Protobuf(fromVectorTileJs(wrapper))).layers[GEOJSON_TILE_LAYER_NAME].feature(0);
    const expectedOffset = [
      (0.5 - asset.groundAnchorUV[0]) * asset.width / asset.pixelRatio,
      (0.5 - asset.groundAnchorUV[1]) * asset.height / asset.pixelRatio,
    ];
    for (const tileFeature of [wrapper.feature(0), decoded]) {
      assert.deepEqual(offset.value.evaluate({ zoom: 18 }, tileFeature), expectedOffset);
      assert.equal(tileFeature.properties.navLng, feature.properties.navLng);
      assert.equal(tileFeature.properties.navLat, feature.properties.navLat);
      for (const zoom of [17.5, 17.75, 18, 19, 20.5, 21]) {
        const logicalWidth = size.value.evaluate({ zoom }, tileFeature) * asset.width / asset.pixelRatio;
        assert.ok(Number.isFinite(logicalWidth) && logicalWidth > 0);
        assert.ok(logicalWidth <= 360 * 0.72 + 1e-8);
      }
    }
    assert.ok(Object.entries(feature.properties).filter(([key]) => key.startsWith("imageScaleAt"))
      .every(([, value]) => typeof value === "number"));
    assert.equal(feature.properties.imageScaleForStops, undefined);
    assert.equal(feature.properties.imageOffset, undefined);
  }
  fake.camera(18);
  const firstWidth = size.value.evaluate({ zoom: 18 }, fake.features[0]) * LANDMARK_V11_ASSETS[0].width / LANDMARK_V11_ASSETS[0].pixelRatio;
  fake.resize(390);
  const resizedWidth = size.value.evaluate({ zoom: 18 }, fake.features[0]) * LANDMARK_V11_ASSETS[0].width / LANDMARK_V11_ASSETS[0].pixelRatio;
  assert.ok(Math.abs(firstWidth - 360 * 0.72) < 1e-8);
  assert.ok(Math.abs(resizedWidth - 390 * 0.72) < 1e-8);
  controller.dispose();
  assert.equal(fake.listeners.get("resize")?.size, 0);
});

test("overview requests no large images; high zoom loads only nearby landmarks below roads and labels", async () => {
  const fake = fakeMap();
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  assert.deepEqual(fake.requests, []);
  assert.deepEqual(fake.layerAdds, [{ id: LANDMARK_BASE_LAYER_ID, before: "ways-ride" }]);
  fake.camera(17.49);
  assert.deepEqual(fake.requests, []);
  fake.camera(18);
  await settle();
  assert.deepEqual(fake.requests, [LANDMARK_V11_ASSETS[0].url]);
  assert.equal(fake.features.length, 1);
  assert.deepEqual(fake.imageAdds, [{ id: LANDMARK_V11_ASSETS[0].imageId, pixelRatio: LANDMARK_V11_ASSETS[0].pixelRatio, sdf: false }]);
  fake.camera(18, 1);
  await settle();
  assert.equal(fake.features[0].properties.landmarkId, "main-library");
  fake.camera(18, 2);
  await settle();
  assert.equal(fake.features[0].properties.landmarkId, "optics-valley-gym");
  assert.equal(fake.requests.length, 3);
  fake.camera(15.4);
  assert.equal(fake.features.length, 0);
  controller.dispose();
});

test("landmarks stay below the first road casing or building label after either layer load order", () => {
  for (const drawingOrder of [
    ["buildings-fill", "art-ways-edge", "ways-ride", "buildings-label", "route-casing"],
    ["buildings-fill", "buildings-label-0", "art-ways-edge", "ways-ride", "route-casing"],
  ]) {
    const fake = fakeMap();
    fake.layers.clear();
    drawingOrder.forEach((id) => fake.layers.set(id, {}));
    const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
    assert.equal(fake.layerAdds[0].before, drawingOrder[1]);
    controller.dispose();
  }
});

test("only loaded, displayed landmarks suppress their original roof, wall and shadow decorations", async () => {
  let finish!: (image: { data: { width: number; height: number; data: Uint8Array } }) => void;
  const fake = fakeMap(() => new Promise((resolve) => { finish = resolve; }));
  const snapshot = JSON.stringify({ buildings, places });
  const east9 = buildings.features.find((feature) => feature.properties?.id === LANDMARK_V11_ASSETS[0].buildingId)!.properties!;
  const library = buildings.features.find((feature) => feature.properties?.id === LANDMARK_V11_ASSETS[1].buildingId)!.properties!;
  const originalFill = fake.layers.get("buildings-fill"), originalOutline = fake.layers.get("buildings-outline");
  const all = [true, true, true], none = [false, false, false];
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  assert.deepEqual(decorationAccepts(fake, east9), all, "overview retains every original decoration");
  fake.camera(18);
  assert.deepEqual(decorationAccepts(fake, east9), all, "an in-flight PNG must not erase fallback art");
  const asset = LANDMARK_V11_ASSETS[0];
  finish({ data: { width: asset.width, height: asset.height, data: new Uint8Array(0) } });
  await settle();
  assert.equal(fake.features.length, 1);
  assert.deepEqual(decorationAccepts(fake, east9), none);
  assert.deepEqual(decorationAccepts(fake, library), all, "a different stable building is not suppressed");
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "teaching" }), all);
  const readyFilter = JSON.stringify(fake.filters.get("art-building-roof"));
  controller.sync(); controller.sync(); fake.resize(390);
  assert.equal(JSON.stringify(fake.filters.get("art-building-roof")), readyFilter, "refreshes never accumulate exclusion predicates");

  fake.panTo([114.4, 30.5]);
  assert.deepEqual(fake.features, []);
  assert.deepEqual(decorationAccepts(fake, east9), all, "leaving the padded viewport restores original art");
  fake.camera(18);
  assert.deepEqual(decorationAccepts(fake, east9), none, "registered images are reused when returning");
  fake.camera(17.49);
  assert.deepEqual(decorationAccepts(fake, east9), all, "zooming below the landmark layer restores art");
  fake.camera(18);
  fake.layers.delete(LANDMARK_BASE_LAYER_ID);
  controller.sync();
  assert.deepEqual(decorationAccepts(fake, east9), all, "a missing symbol layer cannot suppress decoration");
  assert.equal(fake.layers.get("buildings-fill"), originalFill);
  assert.equal(fake.layers.get("buildings-outline"), originalOutline);
  assert.ok(fake.filterWrites.every(({ id }) => (PIXEL_BUILDING_LAYER_IDS as readonly string[]).includes(id)));
  assert.equal(JSON.stringify({ buildings, places }), snapshot, "suppression is a display-only filter");
  controller.dispose();
});

test("decoration suppression composes with MapView category, unnamed and visibility replays and restores on dispose", async () => {
  const fake = fakeMap();
  fake.camera(18);
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  await settle();
  const replay = (buildingCategory: "teaching" | "sports" | null, devUnnamed = false, buildingVisible = true) => {
    syncPixelTextures(fake.map as Parameters<typeof syncPixelTextures>[0], {
      buildingVisible, category: buildingCategory, devUnnamed, waysVisible: true, travel: "walk",
    });
    controller.sync({ buildingCategory, devUnnamed, buildingVisible });
  };
  const east9 = buildings.features.find((feature) => feature.properties?.id === LANDMARK_V11_ASSETS[0].buildingId)!.properties!;
  const all = [true, true, true], none = [false, false, false];
  replay("teaching");
  assert.deepEqual(decorationAccepts(fake, east9), none);
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "teaching", name: "教学楼" }), all);
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "sports", name: "体育馆" }), none);
  replay("sports");
  assert.equal(fake.features.length, 0);
  for (const id of PIXEL_BUILDING_LAYER_IDS) assert.deepEqual(fake.filters.get(id), buildingFillFilter("sports"));
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "sports", name: "体育馆" }), all);

  replay("teaching", true);
  assert.equal(fake.features.length, 0);
  for (const id of PIXEL_BUILDING_LAYER_IDS) assert.deepEqual(fake.filters.get(id), withUnnamedOnly(buildingFillFilter("teaching"), true));
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "teaching", name: "" }), all);
  assert.deepEqual(decorationAccepts(fake, { id: "way/ordinary", category: "teaching", name: "教学楼" }), none);
  assert.deepEqual(decorationAccepts(fake, { id: "way/ground", category: "teaching", area: "ground" }), none);
  assert.deepEqual(decorationAccepts(fake, { id: "relation/10717498", category: "teaching" }), none);

  replay(null, false, false);
  assert.equal(fake.features.length, 0);
  for (const id of PIXEL_BUILDING_LAYER_IDS) {
    assert.deepEqual(fake.filters.get(id), buildingFillFilter(null));
    assert.equal(fake.layouts.get(id)?.visibility, "none");
  }
  replay("teaching");
  assert.deepEqual(decorationAccepts(fake, east9), none);
  controller.dispose();
  assert.deepEqual(fake.features, []);
  assert.equal(fake.layouts.get(LANDMARK_BASE_LAYER_ID)?.visibility, "none");
  for (const id of PIXEL_BUILDING_LAYER_IDS) assert.deepEqual(fake.filters.get(id), buildingFillFilter("teaching"));
  assert.deepEqual(decorationAccepts(fake, east9), all);
  const writes = fake.filterWrites.length;
  controller.dispose(); controller.sync(); fake.camera(18);
  assert.equal(fake.filterWrites.length, writes, "disposed controllers cannot reapply suppression");
});

test("an old controller cannot restore decorations into a replacement style", async () => {
  const fake = fakeMap();
  fake.camera(18);
  const old = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  await settle();
  fake.sources.clear(); fake.layers.delete(LANDMARK_BASE_LAYER_ID);
  const current = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  const source = fake.sources.get(LANDMARK_SOURCE_ID);
  const filter = fake.filters.get("art-building-roof");
  old.dispose();
  assert.equal(fake.sources.get(LANDMARK_SOURCE_ID), source);
  assert.equal(fake.features.length, 1);
  assert.deepEqual(fake.filters.get("art-building-roof"), filter);
  assert.equal(fake.layouts.get(LANDMARK_BASE_LAYER_ID)?.visibility, "visible");
  current.dispose();
});

test("building visibility, category and unnamed-only filters also govern landmark display and loading", async () => {
  const fake = fakeMap();
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  controller.sync({ buildingVisible: false });
  fake.camera(18);
  assert.equal(fake.requests.length, 0);
  controller.sync({ buildingVisible: true, buildingCategory: "sports" });
  assert.equal(fake.requests.length, 0);
  controller.sync({ buildingCategory: null, devUnnamed: true });
  assert.equal(fake.requests.length, 0);
  controller.sync({ devUnnamed: false });
  await settle();
  assert.equal(fake.features.length, 1);
  controller.sync({ buildingCategory: "sports" });
  assert.equal(fake.features.length, 0);
  controller.sync({ buildingCategory: null });
  assert.equal(fake.features.length, 1);
  controller.dispose();
});

test("a high-zoom style installation applies restored filters before requesting landmark images", async () => {
  for (const initialState of [
    { buildingVisible: false },
    { buildingCategory: "sports" },
    { devUnnamed: true },
  ]) {
    const fake = fakeMap();
    fake.camera(18);
    const controller = installLandmarkLayer(fake.map, {
      buildings, places, isCurrent: () => true, initialState,
    });
    await settle();
    assert.deepEqual(fake.requests, [], "the first refresh must honor restored hidden/category/unnamed filters");
    assert.deepEqual(fake.features, []);
    fake.camera(18);
    assert.deepEqual(fake.requests, [], "camera events must preserve the restored filters");
    controller.sync({ buildingVisible: true, buildingCategory: null, devUnnamed: false });
    await settle();
    assert.deepEqual(fake.requests, [LANDMARK_V11_ASSETS[0].url]);
    assert.equal(fake.features.length, 1);
    controller.dispose();
  }
});

test("style invalidation disposes listeners and discards late image loads; the new style reloads images", async () => {
  let resolve!: (image: { data: { width: number; height: number; data: Uint8Array } }) => void;
  const fake = fakeMap(() => new Promise((done) => { resolve = done; }));
  const abort = new AbortController();
  const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true, signal: abort.signal });
  fake.camera(18);
  abort.abort();
  resolve({ data: { width: LANDMARK_V11_ASSETS[0].width, height: LANDMARK_V11_ASSETS[0].height, data: new Uint8Array(0) } });
  await settle();
  assert.equal(fake.imageAdds.length, 0);
  assert.equal(fake.listeners.get("moveend")?.size, 0);
  assert.equal(fake.listeners.get("zoomend")?.size, 0);
  assert.equal(fake.listeners.get("resize")?.size, 0);
  for (const id of PIXEL_BUILDING_LAYER_IDS) assert.deepEqual(fake.filters.get(id), buildingFillFilter(null));
  controller.sync({ buildingVisible: true });
  assert.equal(fake.requests.length, 1);

  fake.sources.clear(); fake.layers.delete(LANDMARK_BASE_LAYER_ID);
  const restored = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
  resolve({ data: { width: LANDMARK_V11_ASSETS[0].width, height: LANDMARK_V11_ASSETS[0].height, data: new Uint8Array(0) } });
  await settle();
  assert.equal(fake.requests.length, 2);
  assert.equal(fake.imageAdds.length, 1);
  assert.equal(fake.features.length, 1);
  restored.sync();
  assert.equal(fake.requests.length, 2, "no duplicate image requests after registration");
  restored.dispose();
});

test("missing and dimension-mismatched images retain the original polygon fallback without retry loops", async () => {
  for (const loader of [
    async () => { throw new Error("404"); },
    async () => ({ data: { width: 24, height: 24, data: new Uint8Array(0) } }),
  ]) {
    const fake = fakeMap(loader);
    const controller = installLandmarkLayer(fake.map, { buildings, places, isCurrent: () => true });
    fake.camera(18);
    await settle();
    controller.sync();
    assert.equal(fake.imageAdds.length, 0);
    assert.equal(fake.features.length, 0);
    assert.equal(fake.requests.length, 1);
    assert.ok(fake.layers.has("buildings-fill"));
    const east9 = buildings.features.find((feature) => feature.properties?.id === LANDMARK_V11_ASSETS[0].buildingId)!.properties!;
    assert.deepEqual(decorationAccepts(fake, east9), [true, true, true], "failed images retain roof, wall and shadow fallback");
    controller.dispose();
  }
});
