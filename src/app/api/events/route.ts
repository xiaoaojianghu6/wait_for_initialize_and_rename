import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { jsonResponse } from "@/core/http";
import { eventStatus } from "@/map/events/status";
import type { EventsFile } from "@/map/events/types";

export const dynamic = "force-dynamic";

/**
 * 活动与热帖。数据由 `pnpm events:sync` 生成到 campus/events.json，
 * 请求路径永远不碰冰岩接口：平台限频按账号算，不能每个访客都去打一次。
 *
 * 同时返回两份：
 * - features：落了地点的活动，GeoJSON FeatureCollection，直接当地图数据源
 * - events：全部活动（含没落地点的），给侧栏「最近热帖」用
 */
export async function GET() {
  let file: EventsFile | null = null;
  try {
    file = JSON.parse(await readFile(join(process.cwd(), "campus/events.json"), "utf8")) as EventsFile;
  } catch {
    file = null;
  }

  if (!file) {
    // 还没跑过 events:sync：返回空集而不是 500，地图照常能开
    return NextResponse.json(
      {
        type: "FeatureCollection",
        generatedAt: null,
        sources: { hot: { ok: false, posts: 0, error: "还没有同步过" }, badminton: { ok: false, matches: 0 } },
        stats: { total: 0, placed: 0, withTime: 0, explicit: 0 },
        features: [],
        events: [],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = Date.now();
  const features = file.events
    .filter((e) => e.place)
    .map((e) => ({
      type: "Feature" as const,
      id: e.id,
      geometry: { type: "Point" as const, coordinates: [e.place!.lng, e.place!.lat] },
      properties: {
        ...e,
        placeName: e.place!.name,
        status: eventStatus(e, now),
      },
    }));

  return jsonResponse({ ...file, type: "FeatureCollection", features });
}
