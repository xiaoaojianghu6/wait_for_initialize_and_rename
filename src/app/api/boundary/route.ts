import { NextResponse } from "next/server";
import { readCampusJson } from "@/core/campus-data";

type Boundary = { bbox: number[]; view: number[]; margin: number; ring: number[][] };

/** 校园边界多边形与镜头范围。地图有界：校外不渲染，镜头也出不去。 */
export async function GET() {
  return NextResponse.json(readCampusJson<Boundary>("boundary.json"));
}
