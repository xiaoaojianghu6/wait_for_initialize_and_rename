import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { AnswerQuestSchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** POST { guess }：回答谜题委托。猜错不算失败，返回提示让玩家再猜 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const body = await parseBody(req, AnswerQuestSchema);
    const player = await currentPlayer(req);
    return getGameService().answerQuest(player.id, id, body.guess);
  });
}
