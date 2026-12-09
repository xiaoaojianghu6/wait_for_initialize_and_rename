/**
 * Renhe 本地 JSON 存储。首次写入将旧三文件迁为单个原子快照 renhe.json。
 * 所有读改写由同一主机、同一数据目录的排他锁保护；不支持分布式文件系统。
 * 锁不自动抢占：进程异常退出留下锁时，需核实进程已退出后人工清理。
 */
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Interest, InterestState } from "./interest";
import type { Item } from "./item";
import type { Profile } from "./profile";

export type RenheData = { items: Item[]; profiles: Profile[]; interests: Interest[] };
const dir = process.env.RENHE_DATA_DIR ?? join(process.cwd(), "data");
const snapshot = join(dir, "renhe.json");
const lockPath = join(dir, ".renhe.lock");
const empty = (): RenheData => ({ items: [], profiles: [], interests: [] });
function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch { throw new Error(`人和数据读取失败：${path}；已停止写入，请先恢复数据`); }
}
function records<T>(raw: unknown, label: string): T[] {
  if (!Array.isArray(raw) || raw.some(v => !v || typeof v !== "object" || typeof v.id !== "string"))
    throw new Error(`人和${label}数据格式错误；已停止写入`);
  return raw as T[];
}
export function readSnapshot(): RenheData {
  if (existsSync(snapshot)) {
    const raw = readJson(snapshot) as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object" || raw.version !== 2) throw new Error("人和快照版本或格式错误；已停止写入");
    return { items: records<Item>(raw.items,"条目"), profiles: records<Profile>(raw.profiles,"信息卡"),
      interests: records<Interest>(raw.interests,"申请") };
  }
  const data = empty();
  for (const key of ["items","profiles","interests"] as const) {
    const path = join(dir,`${key}.json`);
    if (existsSync(path)) (data[key] as unknown[]) = records(readJson(path), key);
  }
  return data;
}
function atomicWrite(data: RenheData): void {
  const temp = join(dir,`.renhe-${process.pid}-${randomUUID()}.tmp`);
  let fd: number | undefined;
  try {
    fd = openSync(temp,"wx",0o600);
    writeFileSync(fd, JSON.stringify({ version: 2, ...data },null,2));
    fsyncSync(fd);
    closeSync(fd); fd = undefined;
    renameSync(temp,snapshot);
  } finally {
    if (fd !== undefined) closeSync(fd);
    if (existsSync(temp)) unlinkSync(temp);
  }
}
/** 同步事务；禁止 callback 返回 Promise 或在事务内嵌套存储写操作。抛错不落盘。 */
export function transaction<T>(fn: (data: RenheData) => T): T {
  mkdirSync(dir,{ recursive: true });
  const deadline = Date.now() + 1500;
  let lock: number | undefined;
  while (lock === undefined) {
    try { lock = openSync(lockPath,"wx",0o600); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (Date.now() >= deadline) throw new Error("人和数据正在更新，或上次退出留下锁；请稍后重试并检查 .renhe.lock");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);
    }
  }
  try {
    writeFileSync(lock,JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }));
    const data = readSnapshot();
    const before = JSON.stringify(data);
    const result = fn(data);
    if (result && typeof (result as { then?: unknown }).then === "function") throw new Error("人和事务不能异步执行");
    if (JSON.stringify(data) !== before) atomicWrite(data);
    return result;
  } finally { closeSync(lock); unlinkSync(lockPath); }
}
export const listItems = (scene?: string) => readSnapshot().items.filter(i => !scene || i.scene === scene);
export const getItem = (id: string) => readSnapshot().items.find(i => i.id === id) ?? null;
export const listProfiles = () => readSnapshot().profiles;
export const getProfile = (id: string) => readSnapshot().profiles.find(p => p.id === id) ?? null;
export const listInterests = () => readSnapshot().interests;
export const getInterest = (id: string) => readSnapshot().interests.find(i => i.id === id) ?? null;
export function addItem(item: Item): Item { return transaction(d => { d.items.push(item); return item; }); }
export function setItemState(id: string,state: Item["state"]): Item | null {
  return transaction(d => { const i = d.items.find(i => i.id === id); if (i) i.state = state; return i ?? null; });
}
export function upsertProfile(profile: Profile): Profile {
  return transaction(d => { const at = d.profiles.findIndex(p => p.id === profile.id);
    if (at < 0) d.profiles.push(profile); else d.profiles[at] = profile; return profile; });
}
export function addInterest(interest: Interest): Interest { return transaction(d => { d.interests.push(interest); return interest; }); }
export function setInterestState(id: string,state: InterestState,decidedAt: string): Interest | null {
  return transaction(d => { const i = d.interests.find(i => i.id === id);
    if (i) { i.state = state; i.decidedAt = decidedAt; } return i ?? null; });
}
export function acceptedFor(data: RenheData,itemId: string): Interest[] {
  return data.interests.filter(i => i.state === "accepted" && (i.fromItemId === itemId || i.toItemId === itemId));
}
export function acceptedProfiles(data: RenheData,itemId: string): string[] {
  return [...new Set(acceptedFor(data,itemId).map(i => i.fromItemId === itemId ? i.toProfileId : i.fromProfileId))];
}
export function acceptedCount(itemId: string): number { return acceptedProfiles(readSnapshot(),itemId).length; }
export function hasOpenInterest(itemA: string,itemB: string): boolean {
  return readSnapshot().interests.some(i => (i.state === "pending" || i.state === "accepted") &&
    ((i.fromItemId === itemA && i.toItemId === itemB) || (i.fromItemId === itemB && i.toItemId === itemA)));
}
export function replaceAll(data: RenheData): void {
  transaction(d => { d.items = data.items; d.profiles = data.profiles; d.interests = data.interests; });
}
