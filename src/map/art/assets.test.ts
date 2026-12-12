import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  ART_LAYER_IDS, ART_POI_CATEGORIES, POI_ASSETS, LANDMARK_ASSETS,
  isApprovedPoiAsset, parseLandmarkMetadata,
  type LandmarkAsset, type LandmarkMetadata, type PoiAsset,
} from "./asset-registry";
import { createPoiIconLayer, poiArtCategory, registerPoiImages, type PoiImageMap } from "./poi-icons";
import { landmarkAnchorOffset, landmarkVisibleAtZoom, prepareLandmarks } from "./landmark-layer";

// Validate against the same style-spec version MapLibre itself resolves, without adding a dependency.
const require = createRequire(import.meta.url);
const maplibreRequire = createRequire(require.resolve("maplibre-gl"));
const { validateStyleMin, featureFilter } = maplibreRequire("@maplibre/maplibre-gl-style-spec");

const food: PoiAsset = {
  category: "food", imageId: "art-poi-food", approvalStatus: "approved",
  url: "/assets/hustmap/poi/food.png",
  png: { width: 96, height: 96, pixelRatio: 4, hasAlpha: true, pixelArtReviewed: true }, reason: "test fixture",
};
const image = { width: 96, height: 96, data: new Uint8Array(96 * 96 * 4) };

function fakeMap(loader: PoiImageMap["loadImage"] = async () => ({ data: image })) {
  const images = new Set<string>();
  const requests: string[] = [];
  const additions: { id: string; options: { pixelRatio: number; sdf: false } }[] = [];
  const map: PoiImageMap = {
    hasImage: (id) => images.has(id),
    loadImage: async (url) => { requests.push(url); return loader(url); },
    addImage: (id, _data, options) => { images.add(id); additions.push({ id, options }); },
  };
  return { map, images, requests, additions };
}

test("POI视觉分类复用字段：不猜未知类别、入口、停车与公共建筑", () => {
  const cases: [Record<string, string>, string | null][] = [
    [{ category: "canteen" }, "food"], [{ category: "shop" }, null],
    [{ category: "sports" }, "sport"], [{ category: "print" }, "print"],
    [{ category: "parcel" }, "service"], [{ category: "charging" }, "charging"],
    [{ category: "public", kind: "library" }, "study"], [{ kind: "bus_stop" }, null],
    [{ category: "parking", kind: "bicycle_parking" }, "bike"], [{ category: "gate" }, null],
    [{ category: "entrance" }, null], [{ category: "public", kind: "hospital" }, null],
    [{ category: "unknown" }, null], [{}, null],
  ];
  for (const [properties, expected] of cases) {
    const before = { ...properties };
    assert.equal(poiArtCategory(properties), expected);
    assert.deepEqual(properties, before, "不修改原有业务分类");
  }
});

test("V1.1指定的八类48px插画按24CSSpx注册；空加载结果仍安全回退", async () => {
  const fake = fakeMap(async () => ({ data: { width: 48, height: 48, data: new Uint8Array(48 * 48 * 4) } }));
  assert.deepEqual(POI_ASSETS.map((asset) => asset.category), [...ART_POI_CATEGORIES]);
  assert.equal(POI_ASSETS.filter(isApprovedPoiAsset).length, 8);
  const loaded = await registerPoiImages(fake.map);
  assert.equal(loaded.size, 8);
  assert.equal(fake.requests.length, 8);
  assert.ok(fake.additions.every(({ options }) => options.pixelRatio === 2 && options.sdf === false));
  assert.ok(createPoiIconLayer(loaded));
  assert.equal(createPoiIconLayer(new Set()), null);
});

test("批准图片按物理/逻辑倍数注册，透明彩色PNG不使用SDF，重复调用不重复注册", async () => {
  const fake = fakeMap();
  assert.deepEqual([...await registerPoiImages(fake.map, { registry: [food] })], ["food"]);
  await registerPoiImages(fake.map, { registry: [food] });
  assert.deepEqual(fake.requests, [food.url]);
  assert.deepEqual(fake.additions, [{ id: food.imageId, options: { pixelRatio: 4, sdf: false } }]);
});

test("图片404/解析失败、draft、无alpha、逻辑倍数不符均降级，不抛出地图错误", async () => {
  const failure = fakeMap(async () => { throw new Error("404 missing PNG"); });
  assert.equal((await registerPoiImages(failure.map, { registry: [food] })).size, 0);
  assert.equal(failure.additions.length, 0);
  const fake = fakeMap();
  for (const asset of [
    { ...food, approvalStatus: "draft" as const },
    { ...food, png: { ...food.png!, hasAlpha: false } },
    { ...food, png: { ...food.png!, pixelRatio: 2 } },
    { ...food, png: { ...food.png!, pixelArtReviewed: false } },
    { ...food, url: "https://example.com/food.png" },
  ]) assert.equal((await registerPoiImages(fake.map, { registry: [asset] })).size, 0);
  assert.deepEqual(fake.requests, []);
});

test("实际图片尺寸必须匹配审核记录", async () => {
  const fake = fakeMap(async () => ({ data: { ...image, width: 48 } }));
  assert.equal((await registerPoiImages(fake.map, { registry: [food] })).size, 0);
  assert.equal(fake.additions.length, 0);
});

test("样式重载/卸载后迟到的loadImage不污染新样式", async () => {
  let resolve!: (value: { data: typeof image }) => void;
  let current = true;
  const fake = fakeMap(() => new Promise((done) => { resolve = done; }));
  const pending = registerPoiImages(fake.map, { registry: [food], isCurrent: () => current });
  current = false;
  resolve({ data: image });
  assert.equal((await pending).size, 0);
  assert.equal(fake.additions.length, 0);
});

test("并发加载只addImage一次；重载图片丢失后可重新注册", async () => {
  const fake = fakeMap();
  await Promise.all([registerPoiImages(fake.map, { registry: [food] }), registerPoiImages(fake.map, { registry: [food] })]);
  assert.equal(fake.additions.length, 1);
  fake.images.clear();
  assert.deepEqual([...await registerPoiImages(fake.map, { registry: [food] })], ["food"]);
  assert.equal(fake.additions.length, 2);
});

test("图标层通过实际MapLibre样式校验；缺失kind与未知category安全回退", () => {
  const layer = createPoiIconLayer(new Set(ART_POI_CATEGORIES));
  assert.ok(layer);
  assert.equal(layer.id, ART_LAYER_IDS.poi);
  assert.equal(layer.source, "pois");
  assert.equal(layer.minzoom, 14.5);
  assert.equal(layer.layout?.["icon-allow-overlap"], false);
  const errors = validateStyleMin({ version: 8, sources: { pois: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, layers: [layer] });
  assert.deepEqual(errors.map((error: { message: string }) => error.message), []);
  const filter = featureFilter(layer.filter);
  const feature = (properties: Record<string, unknown>) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [0, 0] } });
  assert.equal(filter.filter({ zoom: 17 }, feature({ category: "canteen" })), true);
  assert.equal(filter.filter({ zoom: 17 }, feature({})), false);
  assert.equal(filter.filter({ zoom: 17 }, feature({ category: "unknown" })), false);
  assert.equal(filter.filter({ zoom: 17 }, feature({ category: "canteen", dupOfBuilding: "way/123" })), true);
  const foodOnly = createPoiIconLayer(new Set(["food"]));
  assert.ok(foodOnly);
  assert.equal(featureFilter(foodOnly.filter).filter({ zoom: 17 }, feature({ category: "shop" })), false);
});

const metadata: LandmarkMetadata = {
  logicalWidth: 384, logicalHeight: 256, anchorUV: [0.25, 0.75],
  referenceSources: ["reviewed-reference-1"], approvalStatus: "approved",
  cameraDirection: "artistic-isometric", unknownParts: [],
};

test("metadata缺失/越界/缺参考均拒绝，绝不推测底中点锚点", () => {
  assert.deepEqual(parseLandmarkMetadata(metadata), metadata);
  for (const invalid of [null, {}, { ...metadata, anchorUV: undefined }, { ...metadata, anchorUV: [0.5, NaN] },
    { ...metadata, anchorUV: [0.5, 1.1] }, { ...metadata, referenceSources: [] }, { ...metadata, approvalStatus: "unknown" }]) {
    assert.equal(parseLandmarkMetadata(invalid), null);
  }
  assert.deepEqual(landmarkAnchorOffset(metadata), [96, -64]);
  assert.equal(landmarkVisibleAtZoom(16.99), false);
  assert.equal(landmarkVisibleAtZoom(17.5), true);
  assert.equal(landmarkVisibleAtZoom(NaN), false);
});

test("三栋稳定building ID均真实存在，draft无坐标/URL且不生成地标注册计划", () => {
  const buildings = JSON.parse(readFileSync(new URL("../../../campus/buildings.json", import.meta.url), "utf8")) as {
    features: { properties: { id: string; name: string | null } }[];
  };
  assert.equal(LANDMARK_ASSETS.length, 3);
  for (const asset of LANDMARK_ASSETS) {
    assert.ok(buildings.features.some((feature) => feature.properties.id === asset.buildingId), asset.buildingId);
    assert.equal(asset.approvalStatus, "draft");
    assert.equal(asset.metadata, null);
    assert.equal(asset.baseUrl, null);
    assert.equal(asset.shadowUrl, null);
    assert.equal(asset.displayAnchor, null);
    assert.equal(asset.navigationPoint, null);
    assert.equal("placeId" in asset, false, "不长期绑定构建期数字place ID");
  }
  assert.deepEqual(prepareLandmarks(), []);
});

test("地标启用须同时有两张审核PNG、人工元数据与独立display/navigation点", () => {
  const asset: LandmarkAsset = {
    ...LANDMARK_ASSETS[0], approvalStatus: "approved", metadata,
    baseUrl: "/assets/hustmap/landmarks/east9/base.png", shadowUrl: "/assets/hustmap/landmarks/east9/shadow.png",
    basePng: { width: 384, height: 256, pixelRatio: 1, hasAlpha: true, pixelArtReviewed: true },
    shadowPng: { width: 384, height: 256, pixelRatio: 1, hasAlpha: true, pixelArtReviewed: true },
    displayAnchor: [114.4, 30.5], navigationPoint: [114.41, 30.51],
    manualReview: { anchorReviewed: true, referenceRightsConfirmed: true, displayAnchorReviewed: true, navigationPointReviewed: true },
  };
  const ready = prepareLandmarks([asset]);
  assert.equal(ready.length, 1);
  assert.notDeepEqual(ready[0].displayAnchor, ready[0].navigationPoint);
  for (const invalid of [{ ...asset, metadata: null }, { ...asset, shadowUrl: null }, { ...asset, buildingId: "way/unverified" },
    { ...asset, navigationPoint: null }, { ...asset, manualReview: { ...asset.manualReview!, anchorReviewed: false } }]) {
    assert.deepEqual(prepareLandmarks([invalid]), []);
  }
});
