/**
 * 当前玩家：整个服务端唯一解析会话 cookie 的地方。
 *
 * 这一轮是演示身份：cookie 里存 playerId，种子里的演示玩家可以互相切换。
 * 以后接真实冰岩账号时，只需要改这里的解析逻辑，路由和服务都不用动。
 */

import type { NextResponse } from "next/server";
import { DEFAULT_PLAYER_ID, isValidPlayerId } from "../domain/avatar";
import type { Player } from "../domain/types";
import { getGameService } from "./services/game-service";

export const SESSION_COOKIE = "postman_player";

/** 会话保持 30 天 */
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

/** 从请求的 cookie 里读出 playerId；没有或者不合法就返回 null */
export function readSessionPlayerId(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== SESSION_COOKIE) continue;

    let value: string;
    try {
      value = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return null;
    }
    return isValidPlayerId(value) ? value : null;
  }
  return null;
}

/**
 * 当前玩家。路由不要自己解析 cookie，统一从这里拿。
 * 没有 cookie 时回落到默认演示玩家，但不会写 cookie——只有显式切换身份才写。
 */
export async function currentPlayer(req: Request): Promise<Player> {
  return getGameService().ensurePlayer(readSessionPlayerId(req) ?? DEFAULT_PLAYER_ID);
}

/** 把身份写进 httpOnly cookie；只在 https 下加 Secure */
export function attachSessionCookie(req: Request, res: NextResponse, playerId: string): void {
  const forwarded = req.headers.get("x-forwarded-proto");
  const secure = forwarded ? forwarded.split(",")[0].trim() === "https" : new URL(req.url).protocol === "https:";
  res.cookies.set(SESSION_COOKIE, playerId, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}
