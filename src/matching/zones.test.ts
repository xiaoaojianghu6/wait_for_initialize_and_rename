import assert from "node:assert/strict";
import { test } from "node:test";
import { areaOf, AREA_KEYS, CAMPUS_BOX, isArea, ZONE_EDGES } from "./zones";

test("地标落在预期的区域", () => {
  const cases: [string, number, number, string][] = [
    ["东九教学楼", 114.4211, 30.5158, "east"],
    ["东校区图书馆", 114.4269, 30.5128, "east"],
    ["韵苑", 114.4288, 30.5172, "east"],
    ["东十一教学楼", 114.4278, 30.5131, "east"],
    ["主校区图书馆", 114.4059, 30.5147, "central"],
    ["东五楼", 114.4125, 30.5142, "central"],
    ["东六楼", 114.4118, 30.5134, "central"],
    ["南三楼", 114.406, 30.5125, "central"],
    ["紫菘", 114.3966, 30.514, "west"],
    ["西十二楼", 114.4015, 30.5112, "west"],
    ["西一食堂", 114.4004, 30.5165, "west"],
    ["西五楼", 114.4043, 30.5129, "west"],
    ["南一楼", 114.408, 30.512, "south"],
    ["南四楼", 114.4053, 30.5113, "south"],
    ["南五楼", 114.4102, 30.5112, "south"],
    ["光谷体育馆", 114.4127, 30.5104, "south"],
    ["游泳馆", 114.4099, 30.5106, "south"],
    ["中心操场", 114.4135, 30.5115, "south"],
    ["南大门", 114.408, 30.5102, "south"],
  ];
  for (const [name, lng, lat, area] of cases) {
    assert.equal(areaOf(lng, lat), area, name);
  }
});

test("校园外是校外", () => {
  const b = CAMPUS_BOX;
  assert.equal(areaOf(b.west - 0.004, 30.514), "off");
  assert.equal(areaOf(b.east + 0.007, 30.514), "off");
  assert.equal(areaOf(114.41, b.south - 0.0075), "off");
  assert.equal(areaOf(114.41, b.north + 0.007), "off");
  assert.equal(areaOf(114.39, 30.514), "off");
  assert.equal(areaOf(114.44, 30.514), "off");
  assert.equal(areaOf(114.41, 30.5), "off");
  assert.equal(areaOf(114.41, 30.53), "off");
});

test("同一个坐标永远落在同一个区域", () => {
  const points: [number, number][] = [
    [114.4211, 30.5158],
    [114.4059, 30.5147],
    [114.3966, 30.514],
    [114.408, 30.512],
    [114.4, 30.5],
  ];
  for (const [lng, lat] of points) {
    assert.equal(areaOf(lng, lat), areaOf(lng, lat));
  }
});

test("分界线本身归东边和北边", () => {
  assert.equal(areaOf(ZONE_EDGES.westLng, 30.514), "central");
  assert.equal(areaOf(ZONE_EDGES.eastLng, 30.514), "central");
  assert.equal(areaOf(114.41, ZONE_EDGES.southLat), "central");
  assert.equal(areaOf(ZONE_EDGES.westLng - 0.0001, 30.514), "west");
  assert.equal(areaOf(ZONE_EDGES.eastLng + 0.0001, 30.514), "east");
  assert.equal(areaOf(114.41, ZONE_EDGES.southLat - 0.0001), "south");
});

test("isArea 只认五个区域", () => {
  assert.deepEqual(AREA_KEYS, ["east", "central", "west", "south", "off"]);
  assert.equal(isArea("east"), true);
  assert.equal(isArea("off"), true);
  assert.equal(isArea("north"), false);
  assert.equal(isArea(null), false);
  assert.equal(isArea(1), false);
  assert.equal(isArea(""), false);
});
