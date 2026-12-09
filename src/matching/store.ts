/**
 * 存储：条目、信息卡、对接申请、认识关系各一个 JSON 文件，放在 data/。
 *
 * data/ 进 .gitignore：里面有联系方式，不能进仓库。种子在 seed/，
 * `pnpm seed` 把它写进 data/。
 *
 * 读写是「读整个文件、改、写回去」，并发写会互相覆盖。演示级够用，
 * 真上生产要换数据库。
 */

import { join } from "node:path";
import { JsonStore } from "@/core/store";
import type { Interest, InterestState } from "./interest";
import type { Item } from "./item";
import type { Profile } from "./profile";
import type { Relation, RelationState } from "./relation";

const dir = process.env.RENHE_DATA_DIR ?? join(process.cwd(), "data");

const items = new JsonStore<Item[]>(join(dir, "items.json"), []);
const profiles = new JsonStore<Profile[]>(join(dir, "profiles.json"), []);
const interests = new JsonStore<Interest[]>(join(dir, "interests.json"), []);
const relations = new JsonStore<Relation[]>(join(dir, "relations.json"), []);

export function listItems(scene?: string): Item[] {
  const all = items.read();
  return scene ? all.filter((i) => i.scene === scene) : all;
}

export function getItem(id: string): Item | null {
  return items.read().find((i) => i.id === id) ?? null;
}

export function addItem(item: Item): Item {
  const all = items.read();
  all.push(item);
  items.write(all);
  return item;
}

export function setItemState(id: string, state: Item["state"]): Item | null {
  const all = items.read();
  const hit = all.find((i) => i.id === id);
  if (!hit) return null;
  hit.state = state;
  items.write(all);
  return hit;
}

export function listProfiles(): Profile[] {
  return profiles.read();
}

export function getProfile(id: string): Profile | null {
  return profiles.read().find((p) => p.id === id) ?? null;
}

export function upsertProfile(profile: Profile): Profile {
  const all = profiles.read();
  const at = all.findIndex((p) => p.id === profile.id);
  if (at >= 0) all[at] = profile;
  else all.push(profile);
  profiles.write(all);
  return profile;
}

export function listInterests(): Interest[] {
  return interests.read();
}

export function getInterest(id: string): Interest | null {
  return interests.read().find((i) => i.id === id) ?? null;
}

export function addInterest(interest: Interest): Interest {
  const all = interests.read();
  all.push(interest);
  interests.write(all);
  return interest;
}

export function setInterestState(
  id: string,
  state: InterestState,
  decidedAt: string,
): Interest | null {
  const all = interests.read();
  const hit = all.find((i) => i.id === id);
  if (!hit) return null;
  hit.state = state;
  hit.decidedAt = decidedAt;
  interests.write(all);
  return hit;
}

/** 这条条目已经撮合成功的人数：别人申请它并且被同意的次数 */
/**
 * 这条条目已经撮合成功了几个人。
 * 供应侧和需求侧都算：谁发起的不重要，撮合成功一次就多一个人。
 * （需求侧只会是 0 或 1，撮合成功后条目就变成已撮合，不会再有人接。）
 */
export function acceptedCount(itemId: string): number {
  return interests
    .read()
    .filter(
      (i) => i.state === "accepted" && (i.toItemId === itemId || i.fromItemId === itemId),
    ).length;
}

/** 两条条目之间是否已有未结束的申请（待确认或已同意） */
export function hasOpenInterest(itemA: string, itemB: string): boolean {
  return interests
    .read()
    .some(
      (i) =>
        i.state !== "declined" &&
        ((i.fromItemId === itemA && i.toItemId === itemB) ||
          (i.fromItemId === itemB && i.toItemId === itemA)),
    );
}

/* ---------- 认识关系：已经认识 / 不想认识 ---------- */

export function listRelations(viewerId?: string): Relation[] {
  const all = relations.read();
  return viewerId ? all.filter((r) => r.viewerId === viewerId) : all;
}

/** 改成 known / dismissed；state 传 null 表示撤销，恢复推荐 */
export function setRelation(
  viewerId: string,
  targetId: string,
  state: RelationState | null,
  now: Date,
): Relation | null {
  const all = relations.read();
  const at = all.findIndex((r) => r.viewerId === viewerId && r.targetId === targetId);
  if (state === null) {
    if (at >= 0) {
      all.splice(at, 1);
      relations.write(all);
    }
    return null;
  }
  const next: Relation = {
    id: `${viewerId}:${targetId}`,
    viewerId,
    targetId,
    state,
    createdAt: at >= 0 ? all[at].createdAt : now.toISOString(),
  };
  if (at >= 0) all[at] = next;
  else all.push(next);
  relations.write(all);
  return next;
}

/** 把四个文件整体换掉（pnpm seed 用） */
export function replaceAll(data: {
  items: Item[];
  profiles: Profile[];
  interests: Interest[];
  relations?: Relation[];
}): void {
  items.write(data.items);
  profiles.write(data.profiles);
  interests.write(data.interests);
  relations.write(data.relations ?? []);
}
