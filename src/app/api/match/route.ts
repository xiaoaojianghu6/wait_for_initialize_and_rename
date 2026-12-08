import { NextResponse } from "next/server";
import { getItem, listItems } from "@/matching/store";
import { getScene } from "@/matching/scenes";
import { match, type MatchContext } from "@/matching/engine";
import { loadPlaces } from "@/map/places/search";
import { loadGraph } from "@/map/graph/load";
import { route } from "@/map/graph/route";

/**
 * 给一条条目算匹配。
 *
 * 坐标和路网时间都走真实数据：地点从 campus/places.json 查，
 * 步行时间用 campus/graph.json 的 A*。算不出来就在理由里写明，
 * 不拿直线距离冒充步行时间。
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "需要 id" }, { status: 400 });

  const item = getItem(id);
  if (!item) return NextResponse.json({ error: "条目不存在" }, { status: 404 });

  const scene = getScene(item.scene);
  if (!scene) return NextResponse.json({ error: "条目场景已下线" }, { status: 404 });

  const places = loadPlaces();
  const byId = new Map(places.map((p) => [p.id, p]));
  const { graph, adj } = loadGraph();

  const ctx: MatchContext = {
    now: new Date(),
    coordOf: (it) => {
      if (it.placeId == null) return null;
      const p = byId.get(it.placeId);
      return p ? { lng: p.lng, lat: p.lat } : null;
    },
    walkMinutes: (from, to) => {
      const r = route(graph, adj, [from.lng, from.lat], [to.lng, to.lat]);
      return r ? Math.round(r.minutes) : null;
    },
  };

  const candidates = listItems(item.scene)
    .filter((i) => i.id !== item.id && i.state === "open")
    .map((i) => ({ item: i, coord: ctx.coordOf(i) }));

  const results = match(scene, item, candidates, ctx);
  return NextResponse.json({ item, results });
}
