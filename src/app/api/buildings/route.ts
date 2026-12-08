import { jsonResponse } from "@/core/http";
import { readCampusJson } from "@/core/campus-data";

/** 校园建筑轮廓，OSM 原始多边形。自己渲染，不用通用底图综合过的灰块。 */
export async function GET() {
  return jsonResponse(readCampusJson("buildings.json"));
}
