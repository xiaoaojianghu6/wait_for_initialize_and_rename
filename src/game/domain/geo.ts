/**
 * 定位规则：设备报上来的坐标，怎样才算「人在现场」。
 *
 * 纯函数，不碰 Geolocation API。坐标合法性与距离阈值都定在这里，
 * 服务端用它裁决到访是否带现场核验，客户端用同一个阈值决定何时提示到达。
 */

import { ErrorCode, GameError } from "./errors";

/** 判定「在现场」的距离阈值（米）。楼与楼之间的路网约 60–120 米，取中 */
export const ONSITE_RADIUS_M = 100;
/** 导航途中提示「到了」的距离阈值（米） */
export const ARRIVE_RADIUS_M = 60;
/** 坐标精度差过这个数就不再拿来核验，只当参考 */
export const MAX_ACCURACY_M = 150;
/** 一次定位结果最多信多久（毫秒），超时视为过期 */
export const FIX_TTL_MS = 30_000;

export type GeoPoint = { lng: number; lat: number };

export type GeoFix = GeoPoint & {
  /** 浏览器给出的精度半径（米） */
  accuracy: number;
  /** 取到定位的时间戳（毫秒） */
  at: number;
};

export function isValidLngLat(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    Math.abs(lng) <= 180 &&
    Math.abs(lat) <= 90 &&
    !(lng === 0 && lat === 0)
  );
}

/** 两点间的球面距离（米） */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6_371_008.8;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export type OnsiteVerdict = {
  /** 设备到地点的直线距离（米） */
  meters: number;
  /** 是否判定为人在现场 */
  onsite: boolean;
};

/**
 * 现场核验：距离在阈值内、且这次定位的精度不足以把人排除在阈值之外，才算在现场。
 * 精度圈比距离还大时（常见于桌面浏览器按 IP 定位），不下结论。
 */
export function judgeOnsite(place: GeoPoint, fix: GeoFix, radius = ONSITE_RADIUS_M): OnsiteVerdict {
  if (!isValidLngLat(fix.lng, fix.lat)) {
    throw new GameError(ErrorCode.VALIDATION_ERROR, "定位坐标无效");
  }
  const meters = distanceMeters(place, fix);
  const trustworthy = Number.isFinite(fix.accuracy) ? fix.accuracy <= MAX_ACCURACY_M : true;
  return { meters: Math.round(meters), onsite: meters <= radius && trustworthy };
}

/** 定位结果是否还新鲜 */
export function isFreshFix(fix: GeoFix | null | undefined, now = Date.now()): fix is GeoFix {
  return !!fix && now - fix.at <= FIX_TTL_MS;
}

/** 校验接口上传来的定位字段；缺省返回 null */
export function parseGeoInput(input: { lng?: unknown; lat?: unknown; accuracy?: unknown }): GeoFix | null {
  const { lng, lat, accuracy } = input;
  if (lng === undefined && lat === undefined) return null;
  if (typeof lng !== "number" || typeof lat !== "number" || !isValidLngLat(lng, lat)) {
    throw new GameError(ErrorCode.VALIDATION_ERROR, "定位坐标无效");
  }
  const acc = typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : Number.NaN;
  return { lng, lat, accuracy: acc, at: Date.now() };
}
