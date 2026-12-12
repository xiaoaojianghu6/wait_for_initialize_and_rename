import { getGameDatabase } from "@/game/server/db";
import { handleRoute, parseWith } from "@/game/server/http";
import { planRouteBetween } from "@/game/server/services/route-service";
import { RouteQuerySchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** GET ?from=&to=：两个地点之间的步行路线，返回 { meters, minutes, coords } */
export async function GET(req: Request) {
  return handleRoute(() => {
    const query = parseWith(RouteQuerySchema, Object.fromEntries(new URL(req.url).searchParams));
    return planRouteBetween(getGameDatabase().db, query.from, query.to);
  });
}
