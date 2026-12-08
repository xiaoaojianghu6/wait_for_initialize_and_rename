import { semanticProvider } from "@/matching/semantic/server";
import { matchFor } from "@/matching/service";
import { badRequest, send, viewerOf } from "../_renhe";

/** GET ?id=：我这条条目的匹配结果。能配上的在前，按分数降序；被拦的也列出来并说明原因 */
export async function GET(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return badRequest("缺少条目 id");

  return send(await matchFor(viewer, id, new Date(), await semanticProvider()));
}
