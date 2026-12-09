import { test } from "node:test";
import assert from "node:assert/strict";
import { categorize, poiFromTags, CATEGORIES, POI_CATEGORIES } from "./category";

test("食堂商业先于宿舍：韵苑学生食堂不会被宿舍规则抢走", () => {
  assert.equal(categorize("韵苑学生食堂", "yes", "building"), "canteen");
  assert.equal(categorize("紫菘公寓2栋", "apartments", "building"), "dorm");
});

test("宿舍命名规则：韵苑/紫菘/沁苑/东西南北舍/教舍/公寓", () => {
  assert.equal(categorize("韵苑二十一栋", "yes", "building"), "dorm");
  assert.equal(categorize("东十三舍", "residential", "building"), "dorm");
  assert.equal(categorize("教七舍", "yes", "building"), "dorm");
  assert.equal(categorize("沁苑东九舍", "residential", "building"), "dorm");
  assert.equal(categorize("留学生宿舍", "dormitory", "building"), "dorm");
});

test("教职工住宅与学生宿舍分开：喻园/高层小区归 staff", () => {
  assert.equal(categorize("喻园9单元", "yes", "building"), "staff");
  assert.equal(categorize("高层小区3栋", "yes", "building"), "staff");
});

test("公共教学楼与学院楼分开", () => {
  assert.equal(categorize("东九教学楼", "university", "building"), "teaching");
  assert.equal(categorize("西十二楼", "yes", "building"), "teaching");
  assert.equal(categorize("计算机与人工智能大楼", "university", "building"), "college");
  assert.equal(categorize("逸夫科技楼", "yes", "building"), "college");
});

test("体育：ground 一律体育，馆名按正则", () => {
  assert.equal(categorize(null, "pitch", "ground"), "sports");
  assert.equal(categorize("光谷体育馆", "sports_centre", "building"), "sports");
  assert.equal(categorize("游泳馆", "yes", "building"), "sports");
});

test("公共服务：图书馆/医院/活动中心", () => {
  assert.equal(categorize("主校区图书馆", "library", "building"), "public");
  assert.equal(categorize("华科主校区医院", "hospital", "building"), "public");
  assert.equal(categorize("大学生活动中心", "yes", "building"), "public");
});

test("显式标注 tags.category/use 直接采信", () => {
  assert.equal(categorize("随便什么楼", "yes", "building", { category: "canteen" }), "canteen");
  assert.equal(categorize("随便什么楼", "yes", "building", { use: "dorm" }), "dorm");
  // 非法值不采信，落回推断
  assert.equal(categorize("东九教学楼", "yes", "building", { category: "不存在的类" }), "teaching");
});

test("判断不了的归 other，不猜", () => {
  assert.equal(categorize(null, "apartments", "building"), "other");
  assert.equal(categorize("7栋", "yes", "building"), "other");
});

test("分类结果都在 CATEGORIES 里", () => {
  for (const n of ["韵苑1栋", "东九教学楼", "图书馆", "游泳馆", "喻园1单元", null]) {
    assert.ok((CATEGORIES as readonly string[]).includes(categorize(n, "yes", "building")));
  }
});

test("OSM 标签 → POI 类别", () => {
  assert.equal(poiFromTags({ amenity: "bicycle_parking" })?.category, "parking");
  assert.equal(poiFromTags({ amenity: "charging_station" })?.category, "charging");
  assert.equal(poiFromTags({ amenity: "parcel_locker" })?.category, "parcel");
  // 校车以后单独画线路，现在不收站点（站名与实地对不上的那些点已清掉）
  assert.equal(poiFromTags({ highway: "bus_stop" }), null);
  assert.equal(poiFromTags({ barrier: "gate" })?.category, "gate");
  assert.equal(poiFromTags({ shop: "copyshop" })?.category, "print");
  assert.equal(poiFromTags({ entrance: "main" })?.category, "entrance");
  assert.equal(poiFromTags({ building: "yes" }), null);
  const tagSamples: Record<string, string>[] = [
    { amenity: "bicycle_parking" }, { amenity: "charging_station" }, { barrier: "gate" },
  ];
  for (const t of tagSamples) {
    assert.ok((POI_CATEGORIES as readonly string[]).includes(poiFromTags(t)!.category));
  }
});
