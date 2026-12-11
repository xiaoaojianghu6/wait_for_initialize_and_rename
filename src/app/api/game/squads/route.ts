import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { CreateSquadSchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** POST { name }：建一个小队，创建者自动入队 */
export async function POST(req: Request) {
  return handleRoute(async () => {
    const player = await currentPlayer(req);
    const body = await parseBody(req, CreateSquadSchema);
    return getGameService().createSquad(player.id, body.name);
  });
}
