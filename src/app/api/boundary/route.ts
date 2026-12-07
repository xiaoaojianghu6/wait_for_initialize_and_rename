import { NextResponse } from "next/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let cache: unknown = null;

/** 校园边界多边形与镜头范围。地图有界：校外不渲染，镜头也出不去。 */
export async function GET() {
  if (!cache) {
    const path = join(process.cwd(), "campus/boundary.json");
    cache = JSON.parse(readFileSync(path, "utf8"));
  }
  return NextResponse.json(cache);
}
