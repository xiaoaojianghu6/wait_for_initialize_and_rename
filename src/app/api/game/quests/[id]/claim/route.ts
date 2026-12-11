import { handleRoute } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";

export const dynamic = "force-dynamic";

/** POST：委托完成后领取纪念章，只能领一次 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const player = await currentPlayer(req);
    return getGameService().claimQuest(player.id, id);
  });
}
