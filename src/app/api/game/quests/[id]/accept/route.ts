import { handleRoute } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";

export const dynamic = "force-dynamic";

/** POST：接下委托。接取之后才开始计进度 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const player = await currentPlayer(req);
    return getGameService().acceptQuest(player.id, id);
  });
}
