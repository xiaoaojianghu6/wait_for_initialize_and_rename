/**
 * 开发者模式的裁切接口。
 *
 *   GET    /api/dev/cut  读当前裁切线
 *   POST   /api/dev/cut  存一条裁切线并重建校园数据
 *   DELETE /api/dev/cut  清空裁切线并重建
 *
 * 只在开发环境开放：生产环境一律 403，避免运行时改数据。
 */
import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import path from "node:path";

export const dynamic = "force-dynamic";

const run = promisify(execFile);
const CUTS = path.join(process.cwd(), "campus", "cuts.json");

type Point = [number, number];
type Segment = { from: Point; to: Point };

const isPoint = (v: unknown): v is Point =>
  Array.isArray(v) &&
  v.length === 2 &&
  v.every((n) => typeof n === "number" && Number.isFinite(n));

async function readSegments(): Promise<Segment[]> {
  try {
    const raw = await readFile(CUTS, "utf8");
    const parsed = JSON.parse(raw) as { segments?: unknown };
    return Array.isArray(parsed.segments) ? (parsed.segments as Segment[]) : [];
  } catch {
    return [];
  }
}

async function rebuild(): Promise<string[]> {
  const { stdout, stderr } = await run("pnpm", ["campus:build"], {
    cwd: process.cwd(),
    maxBuffer: 10 * 1024 * 1024,
  });
  return `${stdout}${stderr}`.split("\n").filter(Boolean).slice(-8);
}

function denied() {
  return NextResponse.json({ error: "开发者模式只在开发环境可用" }, { status: 403 });
}

export async function GET() {
  if (process.env.NODE_ENV === "production") return denied();
  return NextResponse.json({ segments: await readSegments() });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return denied();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }
  const { from, to } = (body ?? {}) as { from?: unknown; to?: unknown };
  if (!isPoint(from) || !isPoint(to)) {
    return NextResponse.json({ error: "需要两个点 {from:[经度,纬度], to:[经度,纬度]}" }, { status: 400 });
  }
  if (Math.abs(from[0] - to[0]) < 1e-6) {
    return NextResponse.json({ error: "两个点要在东西方向分开，不能竖着点" }, { status: 400 });
  }
  await writeFile(CUTS, `${JSON.stringify({ segments: [{ from, to }] }, null, 2)}\n`, "utf8");
  try {
    const log = await rebuild();
    return NextResponse.json({ ok: true, log });
  } catch (err) {
    const e = err as { message?: string; stdout?: string; stderr?: string };
    return NextResponse.json(
      { error: e.message ?? "重建失败", log: `${e.stdout ?? ""}${e.stderr ?? ""}`.slice(-2000) },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  if (process.env.NODE_ENV === "production") return denied();
  await writeFile(CUTS, `${JSON.stringify({ segments: [] }, null, 2)}\n`, "utf8");
  try {
    const log = await rebuild();
    return NextResponse.json({ ok: true, log });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message ?? "重建失败" }, { status: 500 });
  }
}
