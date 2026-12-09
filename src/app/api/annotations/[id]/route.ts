import { NextResponse } from "next/server";
import { noStoreResponse } from "@/core/http";
import { removeAnnotation, updateAnnotation } from "@/map/annotate/store";

/** 改名字/备注/类别：标点标错字、类别选错时用来纠正。MVP 无认证，先开放。 */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let body: { name?: unknown; note?: unknown; category?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "请求体不是 JSON" }, { status: 400 });
  }
  if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) {
    return NextResponse.json({ error: "名字要是非空字符串" }, { status: 400 });
  }
  const hit = updateAnnotation(id, {
    name: typeof body.name === "string" ? body.name : undefined,
    note: typeof body.note === "string" ? body.note : undefined,
    category: typeof body.category === "string" ? body.category : undefined,
  });
  if (!hit) return NextResponse.json({ error: "没有这条标注" }, { status: 404 });
  return noStoreResponse({ annotation: hit });
}

/** 删除标错的标注。MVP 无认证，先开放；接认证后限作者或管理员。 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = removeAnnotation(id);
  if (!ok) return NextResponse.json({ error: "没有这条标注" }, { status: 404 });
  return noStoreResponse({ ok: true });
}
