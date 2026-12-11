import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { PublishStorySchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** POST { placeId, title, body, image? }：在当前所在地点发布故事 */
export async function POST(req: Request) {
  return handleRoute(async () => {
    const body = await parseBody(req, PublishStorySchema);
    const player = await currentPlayer(req);
    return getGameService().publishStory(player.id, body);
  });
}
