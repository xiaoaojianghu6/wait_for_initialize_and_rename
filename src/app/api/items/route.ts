import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { addItem, listItems } from "@/matching/store";
import { validateItem, type Item } from "@/matching/item";
import { getScene, listScenes } from "@/matching/scenes";

export async function GET(req: Request) {
  const scene = new URL(req.url).searchParams.get("scene") ?? undefined;
  if (scene && !getScene(scene)) {
    return NextResponse.json({ error: `未知场景 ${scene}` }, { status: 400 });
  }
  return NextResponse.json({ items: listItems(scene), scenes: listScenes() });
}

export async function POST(req: Request) {
  let body: Partial<Item>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  const scene = body.scene ? getScene(body.scene) : null;
  if (!scene) {
    return NextResponse.json({ error: `未知场景 ${body.scene}` }, { status: 400 });
  }

  // 选项式字段必须在受控词表里。自由文本字段不进 choices。
  for (const [field, value] of Object.entries(body.choices ?? {})) {
    const allowed = scene.vocab[field];
    if (!allowed) {
      return NextResponse.json(
        { error: `场景 ${scene.key} 没有选项字段 ${field}。自由文本请放 freeform` },
        { status: 400 },
      );
    }
    if (!allowed.includes(value)) {
      return NextResponse.json(
        { error: `${field} 必须是 ${allowed.join(" / ")} 之一` },
        { status: 400 },
      );
    }
  }

  const problem = validateItem(body);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const created = addItem({
    id: randomUUID(),
    scene: scene.key,
    side: body.side!,
    whenStart: body.whenStart!,
    whenEnd: body.whenEnd!,
    placeId: body.placeId ?? null,
    placeName: body.placeName ?? "",
    reachState: body.placeId != null ? "known" : "unknown",
    choices: body.choices ?? {},
    freeform: body.freeform ?? {},
    payload: body.payload ?? {},
    contact: (body.contact ?? "").trim(),
    state: "open",
    owner: body.owner!.trim(),
    createdAt: new Date().toISOString(),
  });

  return NextResponse.json({ item: created }, { status: 201 });
}
