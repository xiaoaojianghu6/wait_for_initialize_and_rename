import { semanticProvider } from "@/matching/semantic/server";
import { randomPair } from "@/matching/service";
import { badRequest, readJson, send, str, viewerOf } from "../../_renhe";

/**
 * POST { itemId }：给我这条勾了随机组队的条目配队友。
 * 对方也勾了才配，直接撮合成功并互相公开联系方式，没有确认环节。
 */
export async function POST(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const itemId = str((await readJson(request)).itemId);
  if (!itemId) return badRequest("缺少条目 id");

  return send(await randomPair(viewer, itemId, new Date(), await semanticProvider()));
}
