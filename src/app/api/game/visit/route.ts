import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { currentWeatherStamp } from "@/game/server/weather";
import { VisitSchema } from "@/game/server/validation";
import { parseGeoInput } from "@/game/domain/geo";

export const dynamic = "force-dynamic";

/** POST { placeId, kind?, lng?, lat?, accuracy? }：到访一个地点。同地点同一天只记一次足迹，但每次都会更新「我在哪」。
 *  带上设备定位时，服务端核验是否人在现场（距离 ≤ 100 米）。 */
export async function POST(req: Request) {
  return handleRoute(async () => {
    const body = await parseBody(req, VisitSchema);
    const player = await currentPlayer(req);
    // 天气拿不到就当作没有限定章，不影响到访本身
    const specialStamp = await currentWeatherStamp();
    return getGameService().visit(player.id, { ...body, geo: parseGeoInput(body), specialStamp });
  });
}
