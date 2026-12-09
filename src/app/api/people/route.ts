import { semanticProvider } from "@/matching/semantic/server";
import { markPerson, peopleFor, type Result } from "@/matching/service";
import { isRelationState, type RelationState } from "@/matching/relation";
import { badRequest, readJson, send, str, viewerOf } from "../_renhe";

/** GET：按我的信息卡推荐可能认识的人 + 我已经标记过的人 */
export async function GET(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");
  const provider = await semanticProvider();
  return send(
    await peopleFor(viewer, (a: string, b: string) => provider.similarity(a, b)),
  );
}

/** POST { targetId, state }：标记已经认识 / 不想认识，state 传 null 撤销 */
export async function POST(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");
  const body = await readJson(request);
  const targetId = str(body.targetId);
  if (!targetId) return badRequest("缺少对方的 id");
  const raw = body.state;
  const state: RelationState | null =
    raw === null || raw === undefined ? null : isRelationState(raw) ? raw : (null as never);
  if (raw != null && !isRelationState(raw)) return badRequest("状态只能是 known、dismissed 或 null");
  const result: Result<{ targetId: string; state: RelationState | null }> = markPerson(
    viewer,
    targetId,
    state,
    new Date(),
  );
  return send(result);
}
