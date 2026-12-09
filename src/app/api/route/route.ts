import { NextResponse } from "next/server";
import { jsonResponse } from "@/core/http";
import { planRoute, loadGraph } from "@/map/graph/load";

function parsePoint(s: string | null): [number, number] | null {
  if (!s) return null;
  const [lng, lat] = s.split(",").map(Number);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const from = parsePoint(searchParams.get("from"));
  const to = parsePoint(searchParams.get("to"));
  if (!from || !to) {
    return NextResponse.json(
      { error: "需要 from 和 to，格式 lng,lat" },
      { status: 400 },
    );
  }

  // 只做校内。地图是有界的，起终点出了校园范围直接拒绝，
  // 不然会被静默吸附到校外的路上去，给出一条不该走的路线。
  const [w, s, e, n] = loadGraph().graph.bbox;
  const outside = (p: [number, number]) => p[0] < w || p[0] > e || p[1] < s || p[1] > n;
  if (outside(from) || outside(to)) {
    return NextResponse.json(
      { error: "只能选校内的点" },
      { status: 400 },
    );
  }

  // mode=ride 时只能步行的路段按步行速度算，并累计要下车的距离
  const mode = searchParams.get("mode") === "ride" ? "ride" : "walk";
  const r = planRoute(from, to, mode);
  if (!r) {
    // 图里有孤岛（主分量占 93.9%），起终点落在不同分量上就是走不通。
    // 如实返回，不假装能到。
    return NextResponse.json(
      { error: "这两点之间路网不连通", from, to },
      { status: 404 },
    );
  }

  return jsonResponse({
    coords: r.coords,
    meters: Math.round(r.meters),
    minutes: Math.round(r.minutes * 10) / 10,
    snapFrom: Math.round(r.snapFrom),
    snapTo: Math.round(r.snapTo),
    mode: r.mode,
    walkOnlyMeters: Math.round(r.walkOnlyMeters),
  });
}
