import { handleRoute, parseBody } from "@/game/server/http";
import { getGameService } from "@/game/server/services/game-service";
import { attachSessionCookie, currentPlayer, readSessionPlayerId } from "@/game/server/session";
import { SessionSchema } from "@/game/server/validation";

export const dynamic = "force-dynamic";

/** GET：当前身份，以及可以切换的演示身份和头像选项 */
export async function GET(req: Request) {
  return handleRoute(async () => {
    const player = await currentPlayer(req);
    return getGameService().session(player.id);
  });
}

/** POST { playerId? }：切换身份。传已知 id 就切过去，传未知 id 就按这个 id 创建，不传就新建游客 */
export async function POST(req: Request) {
  let switchedTo = "";
  const res = await handleRoute(async () => {
    const body = await parseBody(req, SessionSchema);
    const result = getGameService().switchSession(body.playerId ?? null, readSessionPlayerId(req));
    switchedTo = result.player.id;
    return result;
  });
  // 只有切换成功才写 cookie；失败时响应里是统一错误结构，不带身份
  if (switchedTo) attachSessionCookie(req, res, switchedTo);
  return res;
}
