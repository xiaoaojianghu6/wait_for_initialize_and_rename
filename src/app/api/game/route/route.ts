import { getGameDatabase } from "@/game/server/db";
import { handleRoute, parseWith } from "@/game/server/http";
import { planRouteBetween, planRouteFromPoint } from "@/game/server/services/route-service";
import { RouteQuerySchema } from "@/game/server/validation";
import { GameError } from "@/game/domain/errors";

export const dynamic = "force-dynamic";

/** GET ?from=&to=，或 ?to=&fromLng=&fromLat=（从设备实时位置出发）：步行路线，返回 { meters, minutes, coords } */
export async function GET(req: Request) {
  return handleRoute(() => {
    const query = parseWith(RouteQuerySchema, Object.fromEntries(new URL(req.url).searchParams));
    if (query.fromLng !== undefined && query.fromLat !== undefined) {
      return planRouteFromPoint([query.fromLng, query.fromLat], query.to);
    }
    // 没带设备定位时，必须用起点地点（校验层已保证二者必居其一）
    if (!query.from) throw new GameError("VALIDATION_ERROR", "缺少起点");
    return planRouteBetween(getGameDatabase().db, query.from, query.to);
  });
}
