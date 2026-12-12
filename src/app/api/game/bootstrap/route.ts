import { handleRoute } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";

export const dynamic = "force-dynamic";

/** GET：首屏需要的全部数据——地点、地图 meta、我的手账、委托、小队、各地点故事概况和待取信件 */
export async function GET(req: Request) {
  return handleRoute(async () => {
    const player = await currentPlayer(req);
    return getGameService().bootstrap(player.id);
  });
}
