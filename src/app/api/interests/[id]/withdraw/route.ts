import { withdrawInterest } from "@/matching/service";
import { badRequest, send, viewerOf } from "../../../_renhe";

/** 发起人撤回待确认申请，或对接双方任一方退出已确认关系。 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");
  const { id } = await context.params;
  return send(withdrawInterest(viewer,id,new Date()));
}
