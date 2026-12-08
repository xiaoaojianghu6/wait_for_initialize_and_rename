import { decideInterest } from "@/matching/service";
import { badRequest, readJson, send, viewerOf } from "../../../_renhe";

/** POST { decision: "accepted" | "declined" }：被申请的一方决定。同意后双方才看到联系方式 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const { id } = await context.params;
  const body = await readJson(request);
  const decision =
    body.decision === "accepted" ? "accepted" : body.decision === "declined" ? "declined" : null;
  if (!decision) return badRequest("决定只能是 accepted 或 declined");

  return send(decideInterest(viewer, id, decision, new Date()));
}
