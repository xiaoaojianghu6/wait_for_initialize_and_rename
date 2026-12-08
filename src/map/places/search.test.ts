import { test } from "node:test";
import assert from "node:assert/strict";
import { searchPlaces, loadPlaces } from "./search";

// 这些测试跑在仓库自带的 campus/places.json 上（构建产物已提交），
// 等于把「数据 + 检索」一起当回归测：改了分类规则或标注，这里会先红。

test("空查询返回空，不做全量返回", () => {
  assert.deepEqual(searchPlaces(""), []);
  assert.deepEqual(searchPlaces("   "), []);
});

test("别名命中：搜「沁苑」能找到东九至东十三舍", () => {
  const names = searchPlaces("沁苑", 50).map((p) => p.name);
  for (const n of ["东九舍", "东十舍", "东十一舍", "东十二舍", "东十三舍"]) {
    assert.ok(names.includes(n), `沁苑应当命中 ${n}，实际：${names.join("、")}`);
  }
});

test("别名命中：搜「东九楼」能找到东九教学楼", () => {
  const names = searchPlaces("东九楼", 50).map((p) => p.name);
  assert.ok(names.includes("东九教学楼"));
});

test("名字命中排在别名命中前面", () => {
  // 「沁苑」本身是名字命中，东九舍等是别名命中
  const hits = searchPlaces("沁苑", 50);
  const firstAlias = hits.findIndex((p) => !p.name.includes("沁苑"));
  const lastName = hits.map((p) => p.name.includes("沁苑")).lastIndexOf(true);
  assert.ok(firstAlias === -1 || lastName < firstAlias, "名字命中应全部排在别名命中前");
});

test("同档里短名优先：搜「东九」东九舍排在长名前", () => {
  const hits = searchPlaces("东九", 50).filter((p) => p.name.includes("东九"));
  const lengths = hits.map((p) => p.name.length);
  const sorted = [...lengths].sort((a, b) => a - b);
  assert.deepEqual(lengths, sorted);
});

test("给了起点坐标，同档同名长里按距离近的先排", () => {
  const places = loadPlaces();
  const canteens = places.filter((p) => p.name.includes("食堂") && p.category === "canteen");
  assert.ok(canteens.length >= 2, "应当有多个食堂可测");
  const anchor = canteens[0];
  // 排序先按名字长度分档，距离只在同档内起作用，所以只比同名长的
  const hits = searchPlaces("食堂", 50, { lng: anchor.lng, lat: anchor.lat })
    .filter((p) => p.name.includes("食堂") && p.name.length === anchor.name.length);
  assert.equal(hits[0].id, anchor.id, "同名长里离起点最近的食堂应排第一");
});

test("自建 POI 全部带来源，充电/快递/校车/打印四类都有", () => {
  const places = loadPlaces();
  const curated = places.filter((p) => p.source && p.source !== "osm");
  assert.ok(curated.length >= 60, `自建 POI 应不少于 60 条，实际 ${curated.length}`);
  for (const p of curated) {
    assert.ok(p.source && p.source.length > 0, `${p.name} 缺来源`);
  }
  for (const cat of ["charging", "parcel", "bus", "print"]) {
    assert.ok(curated.some((p) => p.category === cat), `缺 ${cat} 类自建 POI`);
  }
});

test("地点 id 唯一，搜索不返回重复条目", () => {
  const places = loadPlaces();
  const ids = places.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "places id 有重复");
  const hits = searchPlaces("楼", 100);
  assert.equal(new Set(hits.map((p) => p.id)).size, hits.length);
});
