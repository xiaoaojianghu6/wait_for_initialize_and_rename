import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { FilterSpecification, LayerSpecification } from "maplibre-gl";
import { GET } from "@/app/api/places/all/route";
import { CAMPUS_LAYERS } from "@/map/layers/registry";
import type { Place } from "@/map/places/search";
import { ART_LAYER_IDS, ART_POI_CATEGORIES, POI_ASSETS, type ArtPoiCategory } from "./asset-registry";
import { IMPORTANT_POI_NAMES, POI_DETAIL_ZOOM, poiArtCategory, poiCategoryFilterExpression } from "./poi-data";
import { createPoiIconLayer, syncPoiArtFilter } from "./poi-icons";

const require = createRequire(import.meta.url);
const maplibreRequire = createRequire(require.resolve("maplibre-gl"));
const { validateStyleMin, featureFilter, expression } = maplibreRequire("@maplibre/maplibre-gl-style-spec");
const places: Place[] = JSON.parse(readFileSync(new URL("../../../campus/places.json", import.meta.url), "utf8"));
const allImages = new Set(ART_POI_CATEGORIES);
const feature = (place: Partial<Place>) => ({
  type: "Feature", properties: place,
  geometry: { type: "Point", coordinates: [place.lng ?? 0, place.lat ?? 0] },
});
const compiledFilters = new Map<FilterSpecification | undefined, ReturnType<typeof featureFilter>>();
const matches = (filter: FilterSpecification | undefined, place: Partial<Place>, zoom = 17) => {
  if (!compiledFilters.has(filter)) compiledFilters.set(filter, featureFilter(filter));
  return compiledFilters.get(filter).filter({ zoom }, feature(place));
};
const findPlace = (name: string) => {
  const place = places.find((p) => p.name === name);
  assert.ok(place, name);
  return place;
};

function validateLayers(layers: LayerSpecification[]) {
  const errors = validateStyleMin({
    version: 8,
    sources: { pois: { type: "geojson", data: { type: "FeatureCollection", features: [] } } },
    layers,
  });
  assert.deepEqual(errors.map((error: { message: string }) => error.message), []);
}

function filterMap(available = [ART_LAYER_IDS.poi, "pois-circle", "pois-label"]) {
  const filters = new Map<string, FilterSpecification | undefined>();
  const map = {
    getLayer: (id: string) => available.includes(id) ? { id } : undefined,
    setFilter: (id: string, filter: FilterSpecification | undefined) => { filters.set(id, filter); },
  } as unknown as Parameters<typeof syncPoiArtFilter>[0];
  return { map, filters };
}

test("八类生产PNG保留指定@48源文件字节、48px与透明通道，注册元数据按24CSSpx解释", () => {
  // SHA-256 recorded directly from the supplied assets/icons/*@48.png originals.
  const sourceSha256: Record<ArtPoiCategory, string> = {
    food: "6a7a8f64291887b075f8401abcd3e4dd454868fb5ddaf8ea021116eb4b16a2db",
    tea: "a796c52618fd1f024d940a87765da648fdb91db7e0960edc85d944d93c737f06",
    print: "ad7ea75dfa6b9a562a79eac6d4e4de9424acb722837259bc02d94d06928d496f",
    study: "06a1d7535c1697041974f4a6bf72563e53919408453736ceac008bce7b8e0a8d",
    sport: "d5be942cb4152f690654723cff7270757059e933a0944767ede9bbfb7741f6f6",
    service: "c33f69e1e32516583d8acccb829a67d6df096ab206fd9e82e46709f674ed9c40",
    bike: "b2a546bdef21e287b89ec8c13133472b77bfeba8af1d4eababf0f9bff728d6cf",
    charging: "27a3dbcbf670cc97ee6b9682fcf81cf9927142bdf0d09e69d3523daab3606301",
  };
  for (const asset of POI_ASSETS) {
    const png = readFileSync(new URL(`../../../public${asset.url}`, import.meta.url));
    assert.equal(createHash("sha256").update(png).digest("hex"), sourceSha256[asset.category], asset.category);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), 48);
    assert.equal(png.readUInt32BE(20), 48);
    assert.equal(png[25], 6, "PNG RGBA color type");
    assert.equal(asset.png?.pixelRatio, 2);
  }
});

test("实际地点API所有feature的JS分类、MapLibre过滤器和最终icon-image严格一致，八类都有真实地点", async () => {
  const original = JSON.stringify(places);
  const collection = await (await GET()).json();
  const layer = createPoiIconLayer(allImages);
  assert.ok(layer);
  validateLayers([layer]);
  const icon = expression.createExpression(layer.layout?.["icon-image"]);
  assert.equal(icon.result, "success");
  const categoryFilters = ART_POI_CATEGORIES.map((category) => ({ category, compiled: featureFilter(poiCategoryFilterExpression(category)) }));
  const layerFilter = featureFilter(layer.filter);
  const seen = new Set<ArtPoiCategory>();
  assert.equal(collection.features.length, places.length, "复用全部现有地点，不增删或重建POI");
  for (const f of collection.features) {
    const place = places.find((p) => p.id === f.properties.id);
    assert.ok(place);
    assert.deepEqual(f.geometry.coordinates, [place.lng, place.lat]);
    const category = poiArtCategory(f.properties);
    const selected = categoryFilters.filter(({ compiled }) => compiled.filter({ zoom: 17 }, f));
    assert.deepEqual(selected.map((item) => item.category), category ? [category] : [], `${place.id}: ${place.name}`);
    assert.equal(layerFilter.filter({ zoom: 17 }, f), Boolean(category), place.name);
    assert.equal(icon.value.evaluate({ zoom: 17 }, f), category ? `art-poi-${category}` : "", place.name);
    if (category) seen.add(category);
  }
  assert.deepEqual([...seen].sort(), [...ART_POI_CATEGORIES].sort());
  assert.equal(JSON.stringify(places), original, "视觉映射不改变地点、业务分类与位置");
});

test("真实误分类反例：银行是服务、医院不作学习、超市不作餐饮、快递不因印务邻居变成打印", () => {
  for (const p of places.filter((p) => p.kind === "bank")) {
    assert.equal(p.category, "canteen", "源数据确实存在食堂与商业混合分类");
    assert.equal(poiArtCategory(p), "service");
    assert.equal(matches(poiCategoryFilterExpression("food"), p), false);
  }
  for (const name of ["东校区医院", "华科主校区医院", "西学生超市", "集贸市场", "韵苑学生活动中心", "体育部仓库", "喻园教育超市·韵苑店"]) {
    assert.equal(poiArtCategory(findPlace(name)), null, name);
  }
  assert.equal(poiArtCategory(findPlace("韵达/顺丰（紫菘印务旁）")), "service");
  assert.equal(poiArtCategory(findPlace("成绩单自助打印终端（校园卡服务中心）")), "print");
  assert.equal(poiArtCategory(findPlace("图书馆打印机")), "print");
  for (const p of places.filter((p) => poiArtCategory(p) === "charging")) {
    assert.equal(p.category, "charging");
    assert.ok(p.source);
  }
  for (const p of places.filter((p) => poiArtCategory(p) === "bike")) assert.equal(p.kind, "bicycle_parking");
  for (const p of [{ kind: "bus_stop", category: "other" }, { kind: "parking", category: "parking", name: "停车场" }, { category: "shop", name: "超市" }]) {
    assert.equal(poiArtCategory(p), null, p.kind ?? p.category);
  }
});

test("MapLibre真实zoom-step过滤器在16级逐步显示，分类筛选与仅部分图片加载均不放宽范围", () => {
  for (const selected of [null, ...ART_POI_CATEGORIES]) {
    const layer = createPoiIconLayer(allImages, selected ? poiCategoryFilterExpression(selected) : undefined);
    assert.ok(layer);
    validateLayers([layer]);
    for (const p of places) {
      const category = poiArtCategory(p);
      const included = Boolean(category && (!selected || category === selected));
      for (const zoom of [14.5, POI_DETAIL_ZOOM - 0.01, POI_DETAIL_ZOOM, 19]) {
        const important = (IMPORTANT_POI_NAMES as readonly string[]).includes(p.name);
        assert.equal(matches(layer.filter, p, zoom), included && (zoom >= POI_DETAIL_ZOOM || important), `${selected}/${zoom}/${p.name}`);
      }
    }
  }
  const subset = new Set<ArtPoiCategory>(["food", "print"]);
  const partial = createPoiIconLayer(subset);
  assert.ok(partial);
  validateLayers([partial]);
  for (const p of places) assert.equal(matches(partial.filter, p), subset.has(poiArtCategory(p) as ArtPoiCategory));
});

test("food PNG缺失时building-backed食堂恢复原circle；八图成功后精确恢复原过滤，不把碰撞当成加载失败", () => {
  const fake = filterMap();
  const missingFood = new Set(ART_POI_CATEGORIES.filter((category) => category !== "food"));
  const canteen = findPlace("韵苑学生食堂");
  assert.ok(canteen.dupOfBuilding);
  syncPoiArtFilter(fake.map, missingFood, null);
  const circle = fake.filters.get("pois-circle");
  assert.equal(matches(circle, canteen, 15), true);
  assert.equal(matches(circle, canteen, 17), true);
  assert.equal(matches(fake.filters.get(ART_LAYER_IDS.poi), canteen), false);
  const layers: LayerSpecification[] = [...fake.filters].map(([id, filter]) => ({ id, type: "circle", source: "pois", filter }));
  validateLayers(layers);
  const originalLayers = CAMPUS_LAYERS.find((entry) => entry.id === "pois")?.layers;
  assert.ok(originalLayers);
  for (let reload = 0; reload < 2; reload++) {
    syncPoiArtFilter(fake.map, allImages, null);
    for (const id of ["pois-circle", "pois-label"]) {
      const original: LayerSpecification | undefined = originalLayers.find((layer) => layer.id === id);
      assert.ok(original && "filter" in original);
      assert.deepEqual(fake.filters.get(id), original.filter, id);
    }
    assert.equal(matches(fake.filters.get("pois-circle"), canteen), false);
    assert.equal(matches(fake.filters.get(ART_LAYER_IDS.poi), canteen), true);
  }
  const originalFoodCircle = findPlace("东园");
  assert.equal(matches(fake.filters.get("pois-circle"), originalFoodCircle), true, "已有圆点仍位于新图标下方");
});

test("分类、清空、样式恢复与全部图片失败保持相同源feature交互；缺失图层可安全重播", () => {
  const fake = filterMap();
  for (const loaded of [allImages, new Set<ArtPoiCategory>()]) {
    for (const selected of ART_POI_CATEGORIES) {
      syncPoiArtFilter(fake.map, loaded, selected);
      for (const p of places) {
        const expected = poiArtCategory(p) === selected;
        assert.equal(matches(fake.filters.get("pois-circle"), p), expected, `${selected}/${p.name}`);
        assert.equal(matches(fake.filters.get("pois-label"), p), expected, `${selected}/${p.name}`);
        assert.equal(matches(fake.filters.get(ART_LAYER_IDS.poi), p), expected && loaded.has(selected), `${selected}/${p.name}`);
      }
    }
    syncPoiArtFilter(fake.map, loaded, null);
    if (!loaded.size) {
      assert.equal(matches(fake.filters.get("pois-circle"), findPlace("主校区图书馆"), 15), true);
      assert.equal(matches(fake.filters.get("pois-circle"), findPlace("南一楼"), 15), false);
      assert.equal(matches(fake.filters.get("pois-circle"), findPlace("南一楼"), 17), true);
    }
  }
  const absent = filterMap([]);
  syncPoiArtFilter(absent.map, new Set(), "food");
  assert.equal(absent.filters.size, 0);
});
