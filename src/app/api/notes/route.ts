import { NextResponse } from "next/server";
import { noStoreResponse } from "@/core/http";
import { aggregateHeat, sanitizeNote, type Note } from "@/map/notes/aggregate";
import { addNote, listNotes, removeNote } from "@/map/notes/store";

export const dynamic = "force-dynamic";

/** 热度 + 留言：GET 给地图图层与卡片用，POST 贴一句，DELETE 撤一条 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const placeId = url.searchParams.get("placeId");
  const notes = listNotes();
  const scoped = placeId === null ? notes : notes.filter((n) => String(n.placeId) === placeId);
  return noStoreResponse({
    heat: aggregateHeat(notes),
    notes: scoped,
  });
}

export async function POST(req: Request) {
  let body: Partial<Note> & { text?: string };
  try {
    body = (await req.json()) as Partial<Note> & { text?: string };
  } catch {
    return NextResponse.json({ error: "body 不是 JSON" }, { status: 400 });
  }

  const clean = sanitizeNote(body);
  if (!clean) return NextResponse.json({ error: "写一句再说" }, { status: 400 });

  const lng = Number(body.lng);
  const lat = Number(body.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return NextResponse.json({ error: "缺少地点坐标" }, { status: 400 });
  }

  const note: Note = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    placeId: Number.isFinite(Number(body.placeId)) ? Number(body.placeId) : 0,
    placeName: (body.placeName ?? "").trim().slice(0, 40) || "这个地点",
    lng,
    lat,
    text: clean.text,
    tag: clean.tag,
    author: (body.author ?? "").trim().slice(0, 20) || "匿名",
    authorId: (body.authorId ?? "").trim().slice(0, 60) || undefined,
    createdAt: new Date().toISOString(),
  };
  addNote(note);
  return noStoreResponse({ note, heat: aggregateHeat(listNotes()) }, { status: 201 });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  const ok = removeNote(id);
  if (!ok) return NextResponse.json({ error: "没有这条留言" }, { status: 404 });
  return noStoreResponse({ ok: true, heat: aggregateHeat(listNotes()) });
}
