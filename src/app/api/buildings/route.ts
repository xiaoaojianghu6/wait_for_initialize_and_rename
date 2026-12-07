import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let cache: unknown = null;

/** 校园建筑轮廓，OSM 原始多边形。自己渲染，不用通用底图综合过的灰块。 */
export async function GET() {
  if (!cache) {
    const path = join(process.cwd(), "campus/buildings.json");
    cache = JSON.parse(readFileSync(path, "utf8"));
  }
  return NextResponse.json(cache);
}
