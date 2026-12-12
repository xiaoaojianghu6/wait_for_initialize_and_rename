import { handleRoute } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";

export const dynamic = "force-dynamic";

/** POST：给故事点赞；再点一次就是取消。点赞变化后会重算这个地点的占领者 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const player = await currentPlayer(req);
    return getGameService().toggleStoryLike(player.id, id);
  });
}
