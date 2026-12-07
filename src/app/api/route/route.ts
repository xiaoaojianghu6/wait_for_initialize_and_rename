import { NextResponse } from "next/server";
import { planRoute } from "@/map/graph/load";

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

  const r = planRoute(from, to);
  if (!r) {
    // 图里有孤岛（主分量占 93.9%），起终点落在不同分量上就是走不通。
    // 如实返回，不假装能到。
    return NextResponse.json(
      { error: "这两点之间路网不连通", from, to },
      { status: 404 },
    );
  }

  return NextResponse.json({
    coords: r.coords,
    meters: Math.round(r.meters),
    minutes: Math.round(r.minutes * 10) / 10,
    snapFrom: Math.round(r.snapFrom),
    snapTo: Math.round(r.snapTo),
  });
}
