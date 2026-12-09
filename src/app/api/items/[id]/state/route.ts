import { changeItemState } from "@/matching/service";
import { badRequest, readJson, send, viewerOf } from "../../../_renhe";

/** POST：发布人自己改状态——标记已交接，或把已撮合的条目重新开放 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const { id } = await context.params;
  const body = await readJson(request);
  const target = body.state === "handed_off" ? "handed_off" : body.state === "open" ? "open" :
    body.state === "cancelled" ? "cancelled" : null;
  if (!target) return badRequest("状态只能是 open、handed_off 或 cancelled");

  return send(changeItemState(viewer, id, target, new Date()));
}
