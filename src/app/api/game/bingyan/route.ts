import { handleRoute } from "@/game/server/http";
import { loadBingyan } from "@/game/server/bingyan/service";
import { listPlaces } from "@/game/server/repos/places";
import { getGameDatabase } from "@/game/server/db";

export const dynamic = "force-dynamic";

/** GET：今天的课表、球局、新鲜事；没配 key 时也返回 200，只是 degraded */
export async function GET() {
  return handleRoute(async () => {
    const { db } = getGameDatabase();
    return loadBingyan(listPlaces(db));
  });
}
