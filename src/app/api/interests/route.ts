import { noStoreResponse } from "@/core/http";
import { createInterest, inboxFor } from "@/matching/service";
import { badRequest, readJson, send, str, viewerOf } from "../_renhe";

/** GET：我的站内信箱——别人申请我的（待我确认）和我申请别人的 */
export async function GET(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");
  return noStoreResponse(inboxFor(viewer));
}

/** POST { fromItemId, toItemId }：拿我的一条去申请别人的一条。只是进候选，等对方确认 */
export async function POST(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const body = await readJson(request);
  const fromItemId = str(body.fromItemId);
  const toItemId = str(body.toItemId);
  if (!fromItemId || !toItemId) return badRequest("缺少条目 id");

  return send(createInterest(viewer, fromItemId, toItemId, new Date()));
}
