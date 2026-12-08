/**
 * 开发者模式的人工修订接口。
 *
 *   GET    /api/dev/edit          读当前的修订清单与已存的裁切线
 *   POST   /api/dev/edit          批量提交：追加若干修订、删掉若干修订、追加若干裁切线，最后只重建一次
 *   DELETE /api/dev/edit?ts=...   按追加时间删掉那条并重建（单条撤销，兼容用）
 *   DELETE /api/dev/edit?id=N     按下标删（兼容；下标会漂移，优先用 ts）
 *
 * 修订写进 campus/edits.yaml，裁切线写进 campus/cuts.json，构建时重新应用一遍，
 * 所以重跑 campus:build 不会丢。只在开发环境开放：生产环境一律 403。
 */
import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";
import { dump, load } from "js-yaml";
import { POI_CATEGORIES } from "@/map/category";
import { cutRegion, type CutSegment, type LngLat } from "@/map/dev/cut";

export const dynamic = "force-dynamic";

const run = promisify(execFile);
const EDITS = path.join(process.cwd(), "campus", "edits.yaml");
const LABELS = path.join(process.cwd(), "campus", "labels.yaml");
const CUTS = path.join(process.cwd(), "campus", "cuts.json");

type EditAction = "rename" | "hide" | "delete" | "set" | "add" | "group";
type EditEntry = {
  action: EditAction;
  target: { id?: number | string; name?: string; kind?: "point" | "building" };
  to?: string;
  /** set 用：改归类 / 补标签 / 写备注 / 挪位置 */
  category?: string;
  tags?: Record<string, string>;
  note?: string;
  move?: [number, number];
  /** 人工调楼名占位顺序：越小越先摆 */
  priority?: number;
  clearPriority?: boolean;
  /** add 用：新地点的坐标，名字放 target.name，归类放 category */
  coords?: [number, number];
  /** group 用：加入哪个群组；clear 为真表示退出群组 */
  group?: string;
  clear?: boolean;
  /** 追加时间，撤销时用它定位，避免按下标删错（下标会随新增/删除漂移） */
  ts?: string;
};

const HEADER = `# 开发者模式里做的修改：改名、隐藏、删除、改属性、挪位置。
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

async function readCuts(): Promise<CutSegment[]> {
  try {
    const parsed = JSON.parse(await readFile(CUTS, "utf8")) as { segments?: CutSegment[] };
    return Array.isArray(parsed.segments) ? parsed.segments : [];
  } catch {
    return [];
  }
}

async function writeCuts(segments: CutSegment[]) {
  await writeFile(CUTS, `${JSON.stringify({ segments }, null, 2)}\n`, "utf8");
}

type LabelsOverride = { name: string; tier: number | null };

const LABELS_HEADER = `# 楼名什么时候出现在地图上。
#
# 一屏塞满名字等于没有名字：主要建筑一进来就该看得到，教职工住宅和无名楼栋
# 等放大到走得近了再出现。这里按类别给层级，层级对应固定的最小缩放级别
# （14 / 16 / 18），构建时写进每栋楼的 labelTier 属性，地图上叠三层同名图层。
#
# 改完这个文件要重跑 pnpm campus:build。
`;

async function readLabels(): Promise<{ tiers: unknown; overrides: Record<string, number> }> {
  try {
    const parsed = load(await readFile(LABELS, "utf8")) as {
      tiers?: unknown;
      overrides?: Record<string, number>;
    } | null;
    return { tiers: parsed?.tiers ?? [], overrides: parsed?.overrides ?? {} };
  } catch {
    return { tiers: [], overrides: {} };
  }
}

async function writeLabels(overrides: Record<string, number>) {
  const { tiers } = await readLabels();
  const body = dump({ tiers, overrides }, { lineWidth: 200 });
  await writeFile(LABELS, `${LABELS_HEADER}${body}`, "utf8");
}

async function rebuild(): Promise<string[]> {
  const { stdout, stderr } = await run("pnpm", ["campus:build"], {
    cwd: process.cwd(),
    maxBuffer: 10 * 1024 * 1024,
  });
  return `${stdout}${stderr}`.split("\n").filter(Boolean).slice(-12);
}

function denied() {
  return NextResponse.json({ error: "开发者模式只在开发环境可用" }, { status: 403 });
}

function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

function isLngLat(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    v.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    Math.abs(v[0] as number) <= 180 &&
    Math.abs(v[1] as number) <= 90
  );
}

/** 校验并归一化一条修订；不合格返回错误文案 */
function normalize(raw: unknown, bump = 0): EditEntry | string {
  if (!raw || typeof raw !== "object") return "修订要不是对象";
  const b = raw as Record<string, unknown>;
  const action = b.action;
  if (
    action !== "rename" &&
    action !== "hide" &&
    action !== "delete" &&
    action !== "set" &&
    action !== "add" &&
    action !== "group"
  ) {
    return "action 只能是 rename / hide / delete / set / add / group";
  }
  const hasId = b.id !== undefined && b.id !== null && b.id !== "";
  const name = typeof b.name === "string" ? b.name : "";
  const kind =
    b.kind === "point" || b.kind === "building" ? (b.kind as "point" | "building") : undefined;
  // 隐藏/删除时带上 kind：「只删点」不能顺着名字把同名的楼一起删掉
  const entry: EditEntry = {
    action,
    target: {
      ...(hasId ? { id: b.id as number | string } : {}),
      ...(name ? { name } : {}),
      ...(kind && (action === "hide" || action === "delete") ? { kind } : {}),
    },
  };
  if (!hasId && !name) return "target 要给出 id 或 name";
  if (action === "add") {
    if (!name.trim()) return "新增地点要有名字";
    if (!isLngLat(b.coords)) return "新增地点要有 coords: [经度, 纬度]";
    entry.coords = [b.coords[0], b.coords[1]];
    if (b.category !== undefined) {
      if (typeof b.category !== "string" || !(POI_CATEGORIES as readonly string[]).includes(b.category)) {
        return `新增地点的 category 只能是 ${POI_CATEGORIES.join(" / ")}`;
      }
    }
  }
  if (action === "group") {
    const clear = b.clear === true;
    const g = typeof b.group === "string" ? b.group.trim() : "";
    if (!clear && !g) return "加入群组要给出 group；退出群组给 clear: true";
    if (clear) entry.clear = true;
    else entry.group = g;
  }
  if (action === "rename" && (typeof b.to !== "string" || !b.to.trim())) return "改名要给出 to";
  if (b.to !== undefined) {
    if (typeof b.to !== "string" || !b.to.trim()) return "to 要是非空字符串";
    entry.to = b.to.trim();
  }
  if (action === "set") {
    const has = ["to", "category", "tags", "note", "move", "priority"].some(
      (k) => b[k] !== undefined,
    );
    if (!has) return "set 至少要给出 to / category / tags / note / move / priority 之一";
  }
  if (b.category !== undefined) {
    if (typeof b.category !== "string") return "category 要是字符串";
    entry.category = b.category;
  }
  if (b.tags !== undefined) {
    if (typeof b.tags !== "object" || b.tags === null) return "tags 要是对象";
    entry.tags = b.tags as Record<string, string>;
  }
  if (b.note !== undefined) {
    if (typeof b.note !== "string") return "note 要是字符串";
    entry.note = b.note;
  }
  if (b.move !== undefined) {
    if (!isLngLat(b.move)) return "move 要是 [经度, 纬度]";
    entry.move = [b.move[0], b.move[1]];
  }
  if (b.priority === null) {
    // null＝撤掉人工调的占位顺序，回到自动算的
    entry.clearPriority = true;
  } else if (b.priority !== undefined) {
    const n = Number(b.priority);
    if (!Number.isFinite(n)) return "priority 要是数字（越小越先摆名字）";
    entry.priority = Math.round(n);
  }
  // 同一批里的条目要各自唯一，否则按 ts 撤销会一次删掉多条
  entry.ts = new Date(Date.now() + bump).toISOString();
  return entry;
}

export async function GET() {
  if (process.env.NODE_ENV === "production") return denied();
  return NextResponse.json({
    edits: await readEdits(),
    cuts: await readCuts(),
    labels: (await readLabels()).overrides,
  });
}

/**
 * 批量提交。body 三种形状都接受：
 *   { entries: [...], remove: [ts...], cuts: [{from, to}...] }   一次做完再重建
 *   { action, id?, name?, to?, ... }                             单条（兼容老的调用）
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return denied();
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad("请求体不是 JSON");
  }

  const rawEntries = Array.isArray(body.entries)
    ? body.entries
    : typeof body.action === "string"
      ? [body]
      : [];
  if (
    !rawEntries.length &&
    !Array.isArray(body.cuts) &&
    !Array.isArray(body.remove) &&
    !Array.isArray(body.labels)
  ) {
    return bad("没有要提交的内容");
  }

  const fresh: EditEntry[] = [];
  for (const [i, raw] of rawEntries.entries()) {
    const one = normalize(raw, i);
    if (typeof one === "string") return bad(one);
    fresh.push(one);
  }

  const dropTs = new Set(
    Array.isArray(body.remove) ? body.remove.filter((t): t is string => typeof t === "string") : [],
  );

  const cuts = await readCuts();
  const freshCuts: CutSegment[] = [];
  if (Array.isArray(body.cuts)) {
    for (const raw of body.cuts) {
      const c = raw as { from?: unknown; to?: unknown };
      if (!isLngLat(c.from) || !isLngLat(c.to)) return bad("裁切线要有 from / to");
      try {
        cutRegion(c.from as LngLat, c.to as LngLat);
      } catch (err) {
        return bad((err as Error).message);
      }
      freshCuts.push({ from: c.from as LngLat, to: c.to as LngLat });
    }
    if (freshCuts.length) await writeCuts([...cuts, ...freshCuts]);
  }

  let labelCount = 0;
  if (Array.isArray(body.labels)) {
    const { overrides } = await readLabels();
    for (const raw of body.labels) {
      const l = raw as { name?: unknown; tier?: unknown };
      const nm = typeof l.name === "string" ? l.name.trim() : "";
      if (!nm) return bad("楼层级覆盖要有 name");
      if (l.tier === null || l.tier === undefined) delete overrides[nm];
      else if (l.tier === 14 || l.tier === 16 || l.tier === 18) overrides[nm] = l.tier;
      else return bad("楼层级覆盖的 tier 只能是 14 / 16 / 18，或者 null 恢复默认");
      labelCount++;
    }
    if (labelCount) await writeLabels(overrides);
  }

  const edits = (await readEdits()).filter((e) => !(e.ts && dropTs.has(e.ts)));
  edits.push(...fresh);
  await writeEdits(edits);

  const log = await rebuild();
  return NextResponse.json({
    edits,
    cuts: await readCuts(),
    added: fresh.length,
    removed: dropTs.size,
    addedCuts: freshCuts.length,
    labels: labelCount,
    log,
  });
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
