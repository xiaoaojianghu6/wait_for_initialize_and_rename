/**
 * 人和层的业务逻辑：建信息卡、发条目、算匹配、申请对接、确认、随机组队、信箱。
 *
 * 接口路由和 `pnpm demo` 都调这里，所以演示脚本走的就是线上同一套规则。
 * 联系方式闸门也在这里：只有本人和对接到的人拿得到 contact。
 */

import { randomBytes } from "node:crypto";
import { incompatibility, match, slotsLeft, type Candidate } from "./engine";
import { newInterestId, type Interest } from "./interest";
import {
  isExpired,
  isLive,
  validateItem,
  whenAny,
  whenSlots,
  type Item,
  type ItemInput,
  type ItemState,
  type When,
} from "./item";
import { publicProfile, validateProfile, type Profile, type PublicProfile } from "./profile";
import {
  handledPeople,
  suggestPeople,
  PEOPLE_MIN_SCORE,
  type HandledPerson,
  type PersonSuggestion,
} from "./people";
import { isRelationState, type Relation, type RelationState } from "./relation";
import { getScene, type SceneConfig } from "./scenes";
import type { SemanticProvider } from "./semantic";
import * as store from "./store";
import type { InboxView, InterestView, MatchView } from "./views";
import { walkMinutesBetween } from "./walk";

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });

/** 随机组队的最低分：跨区又没共同点的不会硬凑 */
export const RANDOM_MIN_SCORE = 12;

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

/** 能不能看对方的联系方式：本人，或者两人之间有撮合成功的对接 */
export function canSeeContact(viewerId: string, targetId: string, interests: Interest[]): boolean {
  if (viewerId === targetId) return true;
  return interests.some(
    (i) =>
      i.state === "accepted" &&
      ((i.fromProfileId === viewerId && i.toProfileId === targetId) ||
        (i.fromProfileId === targetId && i.toProfileId === viewerId)),
  );
}

export function profileFor(viewerId: string, target: Profile): Profile | PublicProfile {
  return canSeeContact(viewerId, target.id, store.listInterests()) ? target : publicProfile(target);
}

/* ---------- 信息卡 ---------- */

export function saveProfile(input: Partial<Profile>, now: Date): Result<Profile> {
  const id = input.id?.trim() || newId("p");
  const old = store.getProfile(id);
  const profile: Profile = {
    id,
    name: (input.name ?? old?.name ?? "").trim(),
    grade: input.grade ?? old?.grade ?? "",
    gender: input.gender ?? old?.gender ?? "",
    major: (input.major ?? old?.major ?? "").trim(),
    story: (input.story ?? old?.story ?? "").replace(/\r\n/g, "\n").trim(),
    tags: input.tags ?? old?.tags ?? [],
    avatar: input.avatar !== undefined ? input.avatar : (old?.avatar ?? null),
    cover: input.cover !== undefined ? input.cover : (old?.cover ?? null),
    contact: (input.contact ?? old?.contact ?? "").trim(),
    createdAt: old?.createdAt ?? now.toISOString(),
  };
  const error = validateProfile(profile);
  if (error) return fail(error);
  return ok(store.upsertProfile(profile));
}

/* ---------- 条目 ---------- */

function cleanChoices(scene: SceneConfig, raw: unknown): Record<string, string> | string {
  if (raw == null) return {};
  if (typeof raw !== "object") return "选项格式不对";
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "string" || value === "") continue;
    const vocab = scene.vocab[key];
    if (!vocab) return `没有「${key}」这个选项字段`;
    const text = value.trim();
    if (vocab.includes(text)) {
      out[key] = text;
      continue;
    }
    // 种类允许自己写：只跟写得一模一样的种类匹配
    if (key === "kind" && text.length > 0 && text.length <= 20) {
      out[key] = text;
      continue;
    }
    return `「${value}」不在${scene.fieldLabels[key] ?? key}的词表里`;
  }
  return out;
}

function cleanFreeform(scene: SceneConfig, raw: unknown): Record<string, string> | string {
  if (raw == null) return {};
  if (typeof raw !== "object") return "文本格式不对";
  const allowed = new Set(scene.freeformFields.map((f) => f.key));
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "string" || value.trim() === "") continue;
    if (!allowed.has(key)) return `没有「${key}」这个文本字段`;
    out[key] = value.trim();
  }
  return out;
}

export function createItem(ownerId: string, input: Partial<ItemInput>, now: Date): Result<Item> {
  if (!store.getProfile(ownerId)) return fail("先建一张信息卡再发条目");
  const scene = getScene(String(input.scene ?? ""));
  if (!scene) return fail("场景不对");

  const choices = cleanChoices(scene, input.choices);
  if (typeof choices === "string") return fail(choices);
  if (!choices.kind) return fail("先选类型");

  const freeform = cleanFreeform(scene, input.freeform);
  if (typeof freeform === "string") return fail(freeform);

  const side = input.side === "demand" ? "demand" : "supply";
  const peopleMax = input.payload?.peopleMax;
  if (scene.peopleMax && side === "supply" && peopleMax == null) {
    return fail("拉人组队要先填人数上限");
  }

  const item: Item = {
    id: newId("it"),
    scene: scene.key,
    side,
    when: normalizeWhen(input.when),
    area: input.area ?? null,
    placeId: typeof input.placeId === "number" ? input.placeId : null,
    placeName: (input.placeName ?? "").trim(),
    choices,
    freeform,
    payload: peopleMax != null ? { peopleMax } : {},
    randomOptIn: Boolean(input.randomOptIn),
    state: "open",
    owner: ownerId,
    createdAt: now.toISOString(),
  };
  const error = validateItem(item);
  if (error) return fail(error);
  return ok(store.addItem(item));
}

/** 时间归一化：没给就当「都行」，给了具体时间段就按顺序排一遍 */
export function normalizeWhen(raw: Partial<When> | undefined): When {
  if (!raw || raw.kind !== "slots") return whenAny();
  const slots = (raw.slots ?? [])
    .map((slot) => ({ start: String(slot?.start ?? ""), end: String(slot?.end ?? "") }))
    .filter((slot) => slot.start && slot.end)
    .sort((a, b) => (a.start < b.start ? -1 : 1));
  return slots.length > 0 ? whenSlots(slots) : whenAny();
}

/** 发布人自己改状态：标记已交接，或把已撮合的条目重新开放 */
export function changeItemState(
  ownerId: string,
  itemId: string,
  target: "open" | "handed_off",
  now: Date,
): Result<Item> {
  const item = store.getItem(itemId);
  if (!item) return fail("条目不存在");
  if (item.owner !== ownerId) return fail("只能改自己的条目");
  if (target === "handed_off") {
    if (item.state === "handed_off") return fail("已经是已交接");
    return ok(store.setItemState(itemId, "handed_off")!);
  }
  if (item.state === "open") return fail("已经是进行中");
  if (isExpired(item, now)) return fail("时间已过的条目不能重新开放");
  return ok(store.setItemState(itemId, "open")!);
}

/* ---------- 匹配 ---------- */

const GONE: Profile = {
  id: "",
  name: "已注销用户",
  grade: "",
  gender: "",
  major: "",
  story: "",
  tags: [],
  avatar: null,
  cover: null,
  contact: "",
  createdAt: "",
};

export function toCandidate(item: Item): Candidate {
  const profile = store.getProfile(item.owner) ?? { ...GONE, id: item.owner };
  return { item, profile, acceptedCount: store.acceptedCount(item.id) };
}

export async function matchFor(
  ownerId: string,
  itemId: string,
  now: Date,
  provider: SemanticProvider,
): Promise<Result<MatchView>> {
  const item = store.getItem(itemId);
  if (!item) return fail("条目不存在");
  if (item.owner !== ownerId) return fail("只能看自己条目的匹配结果");

  const base = toCandidate(item);
  const cands = store
    .listItems(item.scene)
    .filter((i) => i.id !== item.id)
    .map(toCandidate);
  const byId = new Map(cands.map((c) => [c.item.id, c]));

  const results = await match(item.scene, base, cands, {
    now,
    similarity: provider.similarity,
    semanticLabel: provider.label,
  });

  return ok({
    item,
    expired: isExpired(item, now),
    semanticLabel: provider.label,
    slotsLeft: slotsLeft(item, base.acceptedCount),
    results: results.map((r) => {
      const c = byId.get(r.candidateId)!;
      return {
        ...r,
        candidate: c.item,
        profile: profileFor(ownerId, c.profile),
        slotsLeft: slotsLeft(c.item, c.acceptedCount),
      };
    }),
  });
}

/* ---------- 对接申请 ---------- */

function interestView(viewerId: string, interest: Interest): InterestView {
  const interests = store.listInterests();
  const gate = (id: string): Profile | PublicProfile => {
    const p = store.getProfile(id) ?? { ...GONE, id };
    return canSeeContact(viewerId, id, interests) ? p : publicProfile(p);
  };
  const fromItem = store.getItem(interest.fromItemId)!;
  const toItem = store.getItem(interest.toItemId)!;
  return {
    id: interest.id,
    state: interest.state,
    via: interest.via,
    createdAt: interest.createdAt,
    decidedAt: interest.decidedAt,
    fromItem,
    toItem,
    fromProfile: gate(interest.fromProfileId),
    toProfile: gate(interest.toProfileId),
    walkMinutes:
      interest.state === "accepted" ? walkMinutesBetween(fromItem, toItem) : null,
  };
}

/** 发起申请。只进候选列表，等对方确认；对方没同意之前谁也看不到谁的联系方式 */
export function createInterest(
  fromProfileId: string,
  fromItemId: string,
  toItemId: string,
  now: Date,
): Result<InterestView> {
  const from = store.getItem(fromItemId);
  const to = store.getItem(toItemId);
  if (!from || !to) return fail("条目不存在");
  if (from.owner !== fromProfileId) return fail("只能用自己发的条目去申请");
  if (to.owner === fromProfileId) return fail("不能申请自己的条目");
  if (from.scene !== to.scene) return fail("不同场景的条目不能互相申请");
  if (!isLive(from, now)) return fail("你的条目已结束或过期，不能再申请");

  const block = incompatibility(toCandidate(from), toCandidate(to), now);
  if (block) return fail(block.detail);
  if (store.hasOpenInterest(fromItemId, toItemId)) return fail("已经申请过这条了，等对方确认");

  const interest: Interest = {
    id: newInterestId(),
    fromItemId,
    toItemId,
    fromProfileId,
    toProfileId: to.owner,
    state: "pending",
    via: "manual",
    createdAt: now.toISOString(),
    decidedAt: null,
  };
  store.addInterest(interest);
  return ok(interestView(fromProfileId, interest));
}

/** 撮合成功后条目的状态：需求侧和没有名额的供应侧直接已撮合，带上限的供应侧满员才已撮合 */
function stateAfterAccept(item: Item, count: number): ItemState {
  if (item.side === "demand") return "matched";
  if (item.payload.peopleMax != null) {
    return count >= item.payload.peopleMax ? "matched" : "open";
  }
  return "matched";
}

function acceptAndSettle(interest: Interest, now: Date): void {
  store.setInterestState(interest.id, "accepted", now.toISOString());
  for (const id of [interest.fromItemId, interest.toItemId]) {
    const item = store.getItem(id);
    if (!item || item.state !== "open") continue;
    const next = stateAfterAccept(item, store.acceptedCount(id));
    if (next !== item.state) store.setItemState(id, next);
  }
}

/** 被申请的一方决定：同意（撮合成功，联系方式互相公开）或婉拒 */
export function decideInterest(
  profileId: string,
  interestId: string,
  decision: "accepted" | "declined",
  now: Date,
): Result<InterestView> {
  const interest = store.getInterest(interestId);
  if (!interest) return fail("申请不存在");
  if (interest.toProfileId !== profileId) return fail("只有被申请的一方能决定");
  if (interest.state !== "pending") return fail("这条申请已经处理过了");

  if (decision === "declined") {
    store.setInterestState(interest.id, "declined", now.toISOString());
    return ok(interestView(profileId, store.getInterest(interest.id)!));
  }

  const from = store.getItem(interest.fromItemId);
  const to = store.getItem(interest.toItemId);
  if (!from || !to) return fail("条目不存在");
  const block = incompatibility(toCandidate(from), toCandidate(to), now);
  if (block) return fail(block.detail);

  acceptAndSettle(interest, now);
  return ok(interestView(profileId, store.getInterest(interest.id)!));
}

/**
 * 随机组队：双方都勾了随机组队，系统直接配对并互相公开联系方式，没有确认环节。
 * 在能配上的候选里取分数最高的（同分按条目 id 升序），分数低于 RANDOM_MIN_SCORE 的不配。
 */
export async function randomPair(
  profileId: string,
  itemId: string,
  now: Date,
  provider: SemanticProvider,
): Promise<Result<InterestView>> {
  const item = store.getItem(itemId);
  if (!item) return fail("条目不存在");
  if (item.owner !== profileId) return fail("只能给自己的条目配对");
  if (!item.randomOptIn) return fail("这条没勾随机组队");
  if (!isLive(item, now)) return fail("你的条目已结束或过期");

  const view = await matchFor(profileId, itemId, now, provider);
  if (!view.ok) return view;

  const pool = view.value.results.filter(
    (r) =>
      r.verdict === "match" &&
      r.candidate.randomOptIn &&
      r.score >= RANDOM_MIN_SCORE &&
      !store.hasOpenInterest(itemId, r.candidate.id),
  );
  const top = pool[0];
  if (!top) {
    return fail("现在没有合适的随机队友：对方也得勾随机组队，并且和你有共同点");
  }

  const interest: Interest = {
    id: newInterestId(),
    fromItemId: itemId,
    toItemId: top.candidate.id,
    fromProfileId: profileId,
    toProfileId: top.candidate.owner,
    state: "pending",
    via: "random",
    createdAt: now.toISOString(),
    decidedAt: null,
  };
  store.addInterest(interest);
  acceptAndSettle(interest, now);
  return ok(interestView(profileId, store.getInterest(interest.id)!));
}

/* ---------- 认识人：不发条目，直接按信息卡推荐 ---------- */

export type PeopleView = {
  suggestions: PersonSuggestion[];
  handled: HandledPerson[];
  /** 推荐阈值，界面上用一句话说明为什么会推荐这个人 */
  minScore: number;
};

export async function peopleFor(
  viewerId: string,
  similarity: (a: string, b: string) => number | Promise<number>,
): Promise<Result<PeopleView>> {
  const viewer = store.getProfile(viewerId);
  if (!viewer) return fail("先建一张信息卡，才能按信息卡推荐人");
  const relations = store.listRelations(viewerId);
  const suggestions = await suggestPeople({
    viewer,
    profiles: store.listProfiles(),
    items: store.listItems(),
    relations,
    similarity,
  });
  return ok({
    suggestions,
    handled: handledPeople(relations, store.listProfiles(), viewerId),
    minScore: PEOPLE_MIN_SCORE,
  });
}

/** 标记已经认识 / 不想认识；state 传 null 撤销 */
export function markPerson(
  viewerId: string,
  targetId: string,
  state: RelationState | null,
  now: Date,
): Result<{ targetId: string; state: RelationState | null }> {
  if (!viewerId) return fail("缺少身份");
  if (viewerId === targetId) return fail("不能标记自己");
  if (!store.getProfile(targetId)) return fail("这个人没有信息卡");
  if (state !== null && !isRelationState(state)) return fail("状态不对");
  store.setRelation(viewerId, targetId, state, now);
  return ok({ targetId, state });
}

/* ---------- 站内信箱 ---------- */

/** 站内信箱：别人申请我的（待我确认）和我申请别人的。平台只能给自己发通知，所以靠轮询 */
export function inboxFor(profileId: string): InboxView {
  const mine = store
    .listInterests()
    .filter((i) => i.fromProfileId === profileId || i.toProfileId === profileId);
  const order = (a: Interest, b: Interest) => {
    const pending = (i: Interest) => (i.state === "pending" ? 0 : 1);
    if (pending(a) !== pending(b)) return pending(a) - pending(b);
    return a.createdAt < b.createdAt ? 1 : -1;
  };
  return {
    incoming: mine
      .filter((i) => i.toProfileId === profileId)
      .sort(order)
      .map((i) => interestView(profileId, i)),
    outgoing: mine
      .filter((i) => i.fromProfileId === profileId)
      .sort(order)
      .map((i) => interestView(profileId, i)),
  };
}
