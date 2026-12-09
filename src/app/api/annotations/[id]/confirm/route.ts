import { NextResponse } from "next/server";
import { noStoreResponse } from "@/core/http";
import { confirmAnnotation } from "@/map/annotate/store";

/** 有人确认「这条标得对」。confirmations 加一，达到阈值可转可信数据。 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const hit = confirmAnnotation(id);
  if (!hit) return NextResponse.json({ error: "没有这条标注" }, { status: 404 });
  return noStoreResponse({ item: hit });
}
