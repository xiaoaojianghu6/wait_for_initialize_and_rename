import { handleRoute } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";

export const dynamic = "force-dynamic";

/** GET：地点详情——故事列表、占领者、我的到访记录和我在这里拿到的章 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const player = await currentPlayer(req);
    return getGameService().placeDetail(player.id, id);
  });
}
