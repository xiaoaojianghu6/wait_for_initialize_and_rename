/**
 * 开发者模式的人工修订接口。
 *
 *   GET    /api/dev/edit          读当前的修订清单
 *   POST   /api/dev/edit          追加一条（改名 / 隐藏 / 删除）并重建校园数据
 *   DELETE /api/dev/edit?ts=...   按追加时间删掉那条并重建（撤销，推荐）
 *   DELETE /api/dev/edit?id=N     按下标删（兼容；下标会漂移，优先用 ts）
 *
 * 修订写进 campus/edits.yaml，构建时重新应用一遍，所以重跑 campus:build 不会丢。
 * 只在开发环境开放：生产环境一律 403。
 */
import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";
import { dump, load } from "js-yaml";

export const dynamic = "force-dynamic";

const run = promisify(execFile);
const EDITS = path.join(process.cwd(), "campus", "edits.yaml");

type EditAction = "rename" | "hide" | "delete" | "set";
type EditEntry = {
  action: EditAction;
  target: { id?: number | string; name?: string };
  to?: string;
  /** set 用：改归类 / 补标签 / 写备注 */
  category?: string;
  tags?: Record<string, string>;
  note?: string;
  move?: [number, number];
  /** 追加时间，撤销时用它定位，避免按下标删错（下标会随新增/删除漂移） */
  ts?: string;
};

const HEADER = `# 开发者模式里做的修改：改名、隐藏、删除。
# 每次 pnpm campus:build 都会重新应用一遍，撤销就删掉对应那条。
# target 用 id（places.json / buildings.json 里的 id）或 name（当时的名字）。
`;

async function readEdits(): Promise<EditEntry[]> {
  try {
    const raw = await readFile(EDITS, "utf8");
    const parsed = load(raw) as { edits?: unknown } | null;
    return Array.isArray(parsed?.edits) ? (parsed!.edits as EditEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeEdits(edits: EditEntry[]) {
  await writeFile(EDITS, `${HEADER}${dump({ edits }, { lineWidth: 200 })}`, "utf8");
}

async function rebuild(): Promise<string[]> {
  const { stdout, stderr } = await run("pnpm", ["campus:build"], {
    cwd: process.cwd(),
    maxBuffer: 10 * 1024 * 1024,
  });
  return `${stdout}${stderr}`.split("\n").filter(Boolean).slice(-10);
}

function denied() {
  return NextResponse.json({ error: "开发者模式只在开发环境可用" }, { status: 403 });
}

function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

export async function GET() {
  if (process.env.NODE_ENV === "production") return denied();
  return NextResponse.json({ edits: await readEdits() });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return denied();
  let body: {
    action?: unknown;
    id?: unknown;
    name?: unknown;
    to?: unknown;
    category?: unknown;
    tags?: unknown;
    note?: unknown;
    move?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return bad("请求体不是 JSON");
  }
  const action = body.action;
  if (action !== "rename" && action !== "hide" && action !== "delete" && action !== "set") {
    return bad("action 只能是 rename / hide / delete / set");
  }
  const hasId = body.id !== undefined && body.id !== null && body.id !== "";
  const name = typeof body.name === "string" ? body.name : "";
  if (!hasId && !name) return bad("target 要给出 id 或 name");
  if (action === "rename" && (typeof body.to !== "string" || !body.to.trim())) {
    return bad("改名要给出 to");
  }
  if (action === "set") {
    const has = ["to", "category", "tags", "note", "move"].some(
      (k) => body[k as keyof typeof body] !== undefined,
    );
    if (!has) return bad("set 至少要给出 to / category / tags / note 之一");
    if (body.to !== undefined && (typeof body.to !== "string" || !body.to.trim())) {
      return bad("to 要是非空字符串");
    }
    if (body.category !== undefined && typeof body.category !== "string") return bad("category 要是字符串");
    if (body.tags !== undefined && (typeof body.tags !== "object" || body.tags === null)) {
      return bad("tags 要是对象");
    }
    if (body.note !== undefined && typeof body.note !== "string") return bad("note 要是字符串");
    if (body.move !== undefined) {
      const mv = body.move;
      const ok =
        Array.isArray(mv) &&
        mv.length === 2 &&
        mv.every((n) => typeof n === "number" && Number.isFinite(n)) &&
        Math.abs(mv[0]) <= 180 &&
        Math.abs(mv[1]) <= 90;
      if (!ok) return bad("move 要是 [经度, 纬度]");
    }
  }

  const edits = await readEdits();
  const entry: EditEntry = {
    action,
    target: hasId ? { id: body.id as number | string } : { name },
  };
  if (action === "rename") entry.to = (body.to as string).trim();
  if (action === "set") {
    if (typeof body.to === "string") entry.to = body.to.trim();
    if (typeof body.category === "string") entry.category = body.category;
    if (body.tags && typeof body.tags === "object") entry.tags = body.tags as Record<string, string>;
    if (typeof body.note === "string") entry.note = body.note;
    if (Array.isArray(body.move)) entry.move = [body.move[0] as number, body.move[1] as number];
  entry.ts = new Date().toISOString();
  }
  edits.push(entry);
  await writeEdits(edits);

  const log = await rebuild();
  return NextResponse.json({ edits, log });
}

export async function DELETE(req: Request) {
  if (process.env.NODE_ENV === "production") return denied();
  const params = new URL(req.url).searchParams;
  const ts = params.get("ts");
  const edits = await readEdits();
  let removed: EditEntry | undefined;
  if (ts) {
    const at = edits.findIndex((e) => e.ts === ts);
    if (at < 0) return bad("没找到这条修订（ts 对不上）");
    [removed] = edits.splice(at, 1);
  } else {
    const idx = Number(params.get("id"));
    if (!Number.isInteger(idx) || idx < 0 || idx >= edits.length) {
      return bad("id 是指修订清单的下标");
    }
    [removed] = edits.splice(idx, 1);
  }
  await writeEdits(edits);
  const log = await rebuild();
  return NextResponse.json({ removed, edits, log });
}
