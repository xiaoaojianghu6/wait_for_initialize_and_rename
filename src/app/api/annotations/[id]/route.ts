import { NextResponse } from "next/server";
import { noStoreResponse } from "@/core/http";
import { removeAnnotation } from "@/map/annotate/store";

/** 删除标错的标注。MVP 无认证，先开放；接认证后限作者或管理员。 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const ok = removeAnnotation(id);
  if (!ok) return NextResponse.json({ error: "没有这条标注" }, { status: 404 });
  return noStoreResponse({ ok: true });
}
