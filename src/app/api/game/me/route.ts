import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { UpdateMeSchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** PATCH { name?, look?, tone?, item?, title?, squadId? }：改昵称、头像、佩戴称号、加入或退出小队 */
export async function PATCH(req: Request) {
  return handleRoute(async () => {
    const body = await parseBody(req, UpdateMeSchema);
    const player = await currentPlayer(req);
    return getGameService().updateMe(player.id, body);
  });
}
