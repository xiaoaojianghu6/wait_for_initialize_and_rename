import { NextResponse } from "next/server";
import { noStoreResponse } from "@/core/http";
import { randomUUID } from "node:crypto";
import { addAnnotation, listAnnotations } from "@/map/annotate/store";
import { validate, type Annotation } from "@/map/annotate/schema";

export async function GET() {
  return noStoreResponse({ items: listAnnotations() });
}

export async function POST(req: Request) {
  let body: Partial<Annotation>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  const problem = validate(body);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const created = addAnnotation({
    id: randomUUID(),
    target: body.target!,
    category: body.category!.trim(),
    name: body.name!.trim(),
    attrs: body.attrs ?? {},
    note: body.note?.trim() || undefined,
    // MVP 没有统一认证，标注人由前端传。接了认证后这里换成服务端会话身份，
    // 不能信客户端自报。
    author: (body.author ?? "匿名").slice(0, 20),
    createdAt: new Date().toISOString(),
    confirmations: 1,
  });

  return noStoreResponse({ item: created }, { status: 201 });
}
