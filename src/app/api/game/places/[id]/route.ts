import { handleRoute } from "@/game/server/http";
import { getGameDatabase } from "@/game/server/db";
import { getGameService } from "@/game/server/services/game-service";
import { currentPlayer } from "@/game/server/session";
import { deletePlace, getPlace, updatePlaceNaming } from "@/game/server/repos/places";
import { QUEST_DEFS } from "@/game/domain/quest";
import { GameError } from "@/game/domain/errors";

export const dynamic = "force-dynamic";

/** GET：地点详情——故事列表、占领者、我的到访记录和我在这里拿到的章 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const player = await currentPlayer(req);
    return getGameService().placeDetail(player.id, id);
  });
}

/** PATCH：开发者模式改地点信息（?dev=1 或 localStorage.devPlaces=1 的前端会露出入口） */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as { name?: unknown; blurb?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim() : undefined;
    const blurb = typeof body?.blurb === "string" ? body.blurb.trim() : undefined;
    if (name !== undefined && (name.length < 1 || name.length > 24)) {
      throw new GameError("VALIDATION_ERROR", "地点名要 1–24 个字。");
    }
    if (blurb !== undefined && blurb.length > 120) {
      throw new GameError("VALIDATION_ERROR", "简介最长 120 字。");
    }
    const { db } = getGameDatabase();
    const ok = updatePlaceNaming(db, id, {
      name: name === undefined ? undefined : name,
      blurb: blurb === undefined ? undefined : blurb,
    });
    if (!ok) {
      const exists = getPlace(db, id);
      if (!exists) throw new GameError("PLACE_NOT_FOUND", "没有这个地点。", 404);
    }
    const place = getPlace(db, id) ?? null;
    return { id, ...(place ? { name: place.name, blurb: place.blurb } : {}) };
  });
}

/** DELETE：开发者模式删除地点（故事/点赞/到访/图鉴/信件级联删除；委托占用的地点拒绝删） */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await ctx.params;
    const { db } = getGameDatabase();
    const place = getPlace(db, id);
    if (!place) throw new GameError("PLACE_NOT_FOUND", "没有这个地点。", 404);
    const questNames = new Set<string>();
    for (const quest of QUEST_DEFS) for (const step of quest.steps) questNames.add(step.placeName);
    if (questNames.has(place.name)) {
      throw new GameError("VALIDATION_ERROR", `「${place.name}」被校园委托占用，不能删除。`, 409);
    }
    const ok = deletePlace(db, id);
    if (!ok) throw new GameError("PLACE_NOT_FOUND", "没有这个地点。", 404);
    return { id, deleted: true };
  });
}
