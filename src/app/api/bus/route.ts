import { existsSync } from "node:fs";
import { join } from "node:path";
import { readCampusJson } from "@/core/campus-data";
import { jsonResponse } from "@/core/http";

/**
 * 校车三条线路（campus/bus-routes.json，由 scripts/build-bus.ts 生成）。
 *
 * 只画线路示意：官方线路页没有坐标，站名与实地有多处对不上，等实地校过站牌
 * 再做上下车与到站时间。文件缺失时返回空集合，前端退化成「没有校车」而不是 500。
 */
export async function GET() {
  const path = join(process.cwd(), "campus", "bus-routes.json");
  if (!existsSync(path)) {
    return jsonResponse({ type: "FeatureCollection", features: [] });
  }
  return jsonResponse(readCampusJson<unknown>("bus-routes.json"));
}
