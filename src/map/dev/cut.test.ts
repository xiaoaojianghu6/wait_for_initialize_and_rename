import assert from "node:assert/strict";
import test from "node:test";
import { cutRegion, subtractRegion, ringArea, type LngLat } from "./cut";

/** 射线法：点是否在闭合环内（测试自用，避免依赖地图代码）。 */
function inside(ring: LngLat[], [lng, lat]: LngLat): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

test("东西方向的一条线：线以上、两点之间才算裁切区", () => {
  const region = cutRegion([114.42, 30.5208], [114.429, 30.5208]);
  assert.ok(inside(region, [114.424, 30.525]), "线上方应被裁");
  assert.ok(!inside(region, [114.424, 30.516]), "线下方不该被裁");
  assert.ok(!inside(region, [114.435, 30.525]), "两点以东不该被裁");
  assert.ok(!inside(region, [114.41, 30.525]), "两点以西不该被裁");
});

test("斜线：按斜线而不是按纬线裁", () => {
  const region = cutRegion([114.42, 30.5208], [114.43, 30.5198]);
  assert.ok(inside(region, [114.425, 30.5212]), "斜线上方应被裁");
  assert.ok(!inside(region, [114.425, 30.5195]), "斜线下方不该被裁");
});

test("竖着点直接报错，不给出错误结果", () => {
  assert.throws(() => cutRegion([114.424, 30.51], [114.424, 30.53]), /东西方向/);
});

test("subtractRegion 从环里减掉裁切区，剩下的环不再包含被裁点", () => {
  // 一块方形的「湖」：经度 114.42-114.43，纬度 30.515-30.525
  const block: LngLat[] = [
    [114.42, 30.515],
    [114.43, 30.515],
    [114.43, 30.525],
    [114.42, 30.525],
    [114.42, 30.515],
  ];
  const region = cutRegion([114.42, 30.5208], [114.429, 30.5208]);
  const parts = subtractRegion(block, region);
  assert.equal(parts.length, 1, "这条线不该把方块切成两块");
  const rest = parts[0];
  assert.ok(!inside(rest, [114.424, 30.524]), "被裁掉的部分不该还在");
  assert.ok(inside(rest, [114.424, 30.516]), "线下方应该保留");
  assert.ok(ringArea(rest) < ringArea(block), "面积应该变小");
});

test("线上方的裁切区不会盖住两点以西的校园（高层小区那一片）", () => {
  const region = cutRegion([114.4216, 30.5208], [114.428, 30.5208]);
  assert.ok(!inside(region, [114.404, 30.5215]), "西北角高层小区不该被裁");
});
