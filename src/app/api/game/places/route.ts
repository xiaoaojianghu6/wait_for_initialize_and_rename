import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { handleRoute } from "@/game/server/http";
import { getGameDatabase } from "@/game/server/db";
import { findPlaceByName, getPlace, insertPlace } from "@/game/server/repos/places";
import { GameError } from "@/game/domain/errors";

export const dynamic = "force-dynamic";

type RegistryEntry = {
  id: string;
  name: string | null;
  placeId: string | null;
  cat: string;
  x: number;
  y: number;
  lng: number;
  lat: number;
};

let cache: { mtime: number; map: Map<string, RegistryEntry> } | null = null;

/** 楼栋注册表（生成器落盘）：给未命名建筑命名时提供坐标与类别 */
function registry(): Map<string, RegistryEntry> {
  const file = path.join(process.cwd(), "public", "game", "data", "buildings-registry.json");
  const mtime = statSync(file).mtimeMs;
  if (cache && cache.mtime === mtime) return cache.map;
  const parsed = JSON.parse(readFileSync(file, "utf8")) as { buildings: RegistryEntry[] };
  const map = new Map(parsed.buildings.map((b) => [b.id, b]));
  cache = { mtime, map };
  return map;
}

const CAT_TIER: Record<string, number> = { college: 1, teaching: 1, dorm: 2, canteen: 3, sports: 3, public: 3, staff: 4, other: 4 };
const CAT_BLURB: Record<string, string> = {
  college: "院系大楼",
  teaching: "教学楼",
  dorm: "学生宿舍",
  canteen: "食堂",
  sports: "运动场地",
  public: "公共建筑",
  staff: "教职工区",
  other: "校园建筑",
};

/** POST：开发者模式给未命名建筑命名（ body: { bid: "way/123", name, blurb? } ） */
export async function POST(req: Request) {
  return handleRoute(async () => {
    const body = (await req.json().catch(() => null)) as { bid?: unknown; name?: unknown; blurb?: unknown } | null;
    const bid = typeof body?.bid === "string" ? body.bid.trim() : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const blurb = typeof body?.blurb === "string" ? body.blurb.trim() : "";
    if (!bid) throw new GameError("VALIDATION_ERROR", "缺少建筑 id。");
    if (name.length < 1 || name.length > 24) throw new GameError("VALIDATION_ERROR", "地点名要 1–24 个字。");
    const entry = registry().get(bid);
    if (!entry) throw new GameError("VALIDATION_ERROR", "注册表里没有这栋楼，重新跑 pnpm game:map 再试。", 404);
    const { db } = getGameDatabase();
    const id = `b-${bid.replace(/[^a-z0-9]+/gi, "-")}`;
    if (getPlace(db, id)) throw new GameError("VALIDATION_ERROR", "这栋楼已经有地点档案了。");
    if (findPlaceByName(db, name)) throw new GameError("VALIDATION_ERROR", "已经有叫这个名字的地点了。");
    const place = insertPlace(db, {
      id,
      name,
      blurb: blurb.slice(0, 120) || CAT_BLURB[entry.cat] || "校园建筑",
      tier: CAT_TIER[entry.cat] ?? 3,
      category: entry.cat,
      kind: "building",
      source: "dev",
      x: entry.x,
      y: entry.y,
      lng: entry.lng,
      lat: entry.lat,
      building: bid,
    });
    return { id: place.id, name: place.name, blurb: place.blurb, tier: place.tier, x: place.x, y: place.y };
  });
}
