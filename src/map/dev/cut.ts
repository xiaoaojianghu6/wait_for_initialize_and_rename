import polygonClipping from "polygon-clipping";

/** 经纬度点：[经度, 纬度] */
export type LngLat = [number, number];

/** 裁切线段；两点必须东西分开（不能竖着点）。 */
export type CutSegment = { from: LngLat; to: LngLat };

// 线段向两端延长、向线上方抬高的余量，单位度。0.5 度足够盖住整个校园。
const EXTEND = 0.5;
const HEIGHT = 0.5;

/**
 * 由开发者点的两个点算出「线以上」的裁切区域。
 *
 * 区域 = 两点所在经度区间（垂直的带） ∩ 线段北侧半平面。
 * 之所以不能整条纬线裁平：线上方还有西北角高层小区、精密重力、东北角那条臂，
 * 都属于校园，只裁两点之间这段窗口。
 */
export function cutRegion(a: LngLat, b: LngLat): LngLat[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.abs(dx) < 1e-6) {
    throw new Error("两个点要在东西方向分开，不能竖着点");
  }
  const len = Math.hypot(dx, dy);
  const d: LngLat = [dx / len, dy / len];
  // 线段法线，取朝北那一侧
  let n: LngLat = [-d[1], d[0]];
  if (n[1] < 0) n = [-n[0], -n[1]];

  const xmin = Math.min(a[0], b[0]);
  const xmax = Math.max(a[0], b[0]);
  const aExt: LngLat = [a[0] - d[0] * EXTEND, a[1] - d[1] * EXTEND];
  const bExt: LngLat = [b[0] + d[0] * EXTEND, b[1] + d[1] * EXTEND];
  const halfPlane: LngLat[] = [
    aExt,
    bExt,
    [bExt[0] + n[0] * HEIGHT, bExt[1] + n[1] * HEIGHT],
    [aExt[0] + n[0] * HEIGHT, aExt[1] + n[1] * HEIGHT],
    aExt,
  ];
  const slab: LngLat[] = [
    [xmin, 0],
    [xmax, 0],
    [xmax, 60],
    [xmin, 60],
    [xmin, 0],
  ];

  const inter = polygonClipping.intersection([slab], [halfPlane]);
  if (!inter.length) throw new Error("裁切区域算不出来：两个点是不是挨得太近？");
  const biggest = inter.reduce((x, y) => (y[0].length > x[0].length ? y : x));
  return biggest[0].map(([lng, lat]) => [lng, lat] as LngLat);
}

/**
 * 从闭合环里减掉裁切区域，返回剩下的环（闭合）。
 * 正常情况只返回一个环；被切成两半时调用方自行决定取舍。
 */
export function subtractRegion(ring: LngLat[], region: LngLat[]): LngLat[][] {
  const out = polygonClipping.difference([ring], [region]);
  return out
    .map((poly) => poly[0].map(([lng, lat]) => [lng, lat] as LngLat))
    .filter((r) => r.length >= 4);
}

/** 闭合环的绝对面积（平方度），只用来比较大小。 */
export function ringArea(ring: LngLat[]): number {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2);
}
