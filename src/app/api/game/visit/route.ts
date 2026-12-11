import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { VisitSchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** POST { placeId, kind? }：到访一个地点。同地点同一天只记一次足迹，但每次都会更新「我在哪」 */
export async function POST(req: Request) {
  return handleRoute(async () => {
    const body = await parseBody(req, VisitSchema);
    const player = await currentPlayer(req);
    return getGameService().visit(player.id, body);
  });
}
