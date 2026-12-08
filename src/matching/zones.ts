/**
 * 区域：地点的粗粒度选项。
 *
 * 详细地点不参与打分（用户决定：文本才是主要打分模态，东区西区这类就是选项）。
 * 区域是选项，走规则匹配：同区加 8 分，跨区减 8 分，没填不加不扣。
 *
 * 映射是固定的经纬度分界，不依赖 campus/places.json 是否重建，
 * 所以同一个经纬度永远落在同一个区域。分界对着校园的实际路网和地标定：
 * - 西区 / 中区：迎宾路（东经 114.4046），西五楼在西，主图在东
 * - 中区 / 东区：光谷大道（东经 114.4190），东九教学楼在东，沁苑在西
 * - 南区 / 中区：北纬 30.5125，南一楼到南大门、体育馆、游泳馆、中心操场在南
 */

export type AreaKey = "east" | "central" | "west" | "south" | "off";

export const AREA_KEYS: AreaKey[] = ["east", "central", "west", "south", "off"];

export const AREA_LABEL: Record<AreaKey, string> = {
  east: "东区",
  central: "中区",
  west: "西区",
  south: "南区",
  off: "校外",
};

/** 界面上给用户看的范围提示 */
export const AREA_HINT: Record<AreaKey, string> = {
  east: "东九楼、韵苑、东图一带",
  central: "主图、东一楼到东七楼一带",
  west: "紫菘、西十二楼、西一食堂一带",
  south: "南一楼到南大门、体育馆、游泳馆一带",
  off: "校园范围以外",
};

export function isArea(v: unknown): v is AreaKey {
  return typeof v === "string" && AREA_KEYS.includes(v as AreaKey);
}

/** 校园范围的粗略外接矩形（经度、纬度）。矩形外一律算校外 */
export const CAMPUS_BOX = { west: 114.394, east: 114.433, south: 30.5075, north: 30.523 };

/** 校园内的三条分界 */
export const ZONE_EDGES = { westLng: 114.4046, eastLng: 114.419, southLat: 30.5125 };

/** 坐标落在哪个区域 */
export function areaOf(lng: number, lat: number): AreaKey {
  const box = CAMPUS_BOX;
  const inside =
    lng >= box.west && lng <= box.east && lat >= box.south && lat <= box.north;
  if (!inside) return "off";
  if (lng < ZONE_EDGES.westLng) return "west";
  if (lng > ZONE_EDGES.eastLng) return "east";
  if (lat < ZONE_EDGES.southLat) return "south";
  return "central";
}
