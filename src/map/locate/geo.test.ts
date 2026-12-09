import { test } from "node:test";
import assert from "node:assert/strict";
import { gcj02ToWgs84, wgs84ToGcj02, pointInPolygon } from "./geo";

test("WGS-84 → GCJ-02 → WGS-84 往返收敛到米级", () => {
  // 华科校内一点
  const [lng, lat] = [114.4125, 30.5169];
  const [gLng, gLat] = wgs84ToGcj02(lng, lat);
  // 偏移应该在几百米量级，不是零
  assert.ok(Math.abs(gLng - lng) > 0.001, "GCJ-02 应当有可观察的偏移");
  const [backLng, backLat] = gcj02ToWgs84(gLng, gLat);
  assert.ok(Math.abs(backLng - lng) < 1e-6, `经度往返误差 ${backLng - lng}`);
  assert.ok(Math.abs(backLat - lat) < 1e-6, `纬度往返误差 ${backLat - lat}`);
});

test("不转换直接用会偏 300-500 米", () => {
  const [lng, lat] = [114.4125, 30.5169];
  const [gLng, gLat] = wgs84ToGcj02(lng, lat);
  const dLng = (gLng - lng) * 111320 * Math.cos((lat * Math.PI) / 180);
  const dLat = (gLat - lat) * 110540;
  const meters = Math.hypot(dLng, dLat);
  assert.ok(meters > 300 && meters < 600, `偏移 ${meters.toFixed(0)} 米`);
});

test("境外坐标不转换", () => {
  assert.deepEqual(wgs84ToGcj02(-74, 40.7), [-74, 40.7]);
  assert.deepEqual(gcj02ToWgs84(-74, 40.7), [-74, 40.7]);
});

test("点在多边形内外的判定", () => {
  const square: [number, number][] = [
    [0, 0], [10, 0], [10, 10], [0, 10], [0, 0],
  ];
  assert.equal(pointInPolygon([5, 5], square), true);
  assert.equal(pointInPolygon([15, 5], square), false);
  assert.equal(pointInPolygon([5, -1], square), false);
});
