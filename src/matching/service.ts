/**
 * 人和业务服务。所有写操作在 Renhe 快照事务内复查当前状态。
 * viewerId 仍由演示身份头提供，以下所有权检查不等于真实账号认证。
 */
import { randomBytes } from "node:crypto";
import { evaluatePair, match, slotsLeft, type Candidate } from "./engine";
import { newInterestId, type Interest, type InterestVia } from "./interest";
import { isExpired, isLive, validateItem, type Item, type ItemInput } from "./item";
import { publicProfile, validateProfile, type Profile, type PublicProfile } from "./profile";
import { getScene, type SceneConfig } from "./scenes";
import { parseAbilities, parseMatchingSpec, relationshipFor, specFor } from "./spec";
import type { SemanticProvider } from "./semantic";
import * as store from "./store";
import type { RenheData } from "./store";
import type { InboxView, InterestView, MatchView } from "./views";
import { walkMinutesBetween } from "./walk";

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T = never>(error: string): Result<T> => ({ ok: false, error });
const demand = (condition: unknown, message: string): void => { if (!condition) throw new Error(message); };
function attempt<T>(fn: () => T): Result<T> {
  try { return ok(fn()); } catch (error) { return fail(error instanceof Error ? error.message : "人和操作失败"); }
}
export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(5).toString("hex")}`;
}
export function canSeeContact(viewerId: string, targetId: string, interests: Interest[]): boolean {
  return viewerId === targetId || interests.some(i => i.state === "accepted" &&
    ((i.fromProfileId === viewerId && i.toProfileId === targetId) ||
     (i.fromProfileId === targetId && i.toProfileId === viewerId)));
}
const GONE: Profile = { id: "", name: "已注销用户", grade: "", gender: "", major: "", intro: "", tags: [], contact: "", createdAt: "" };
function gated(data: RenheData, viewerId: string, target: Profile): Profile | PublicProfile {
  return canSeeContact(viewerId,target.id,data.interests) ? target : publicProfile(target);
}
export function profileFor(viewerId: string,target: Profile): Profile | PublicProfile {
  return gated(store.readSnapshot(),viewerId,target);
}
export function saveProfile(input: Partial<Profile>,now: Date): Result<Profile> {
  return attempt(() => store.transaction(data => {
    const id = input.id?.trim() || newId("p");
    demand(id.length <= 100,"身份编号过长");
    const old = data.profiles.find(p => p.id === id);
    const profile: Profile = {
      id, name: (input.name ?? old?.name ?? "").trim(), grade: input.grade ?? old?.grade ?? "",
      gender: input.gender ?? old?.gender ?? "", major: (input.major ?? old?.major ?? "").trim(),
      intro: (input.intro ?? old?.intro ?? "").trim(), tags: input.tags ?? old?.tags ?? [],
      contact: (input.contact ?? old?.contact ?? "").trim(), createdAt: old?.createdAt ?? now.toISOString(),
      ...(input.abilities !== undefined ? { abilities: parseAbilities(input.abilities) } :
        old?.abilities ? { abilities: old.abilities } : {}),
    };
    const error = validateProfile(profile); demand(!error,error ?? "");
    const at = data.profiles.findIndex(p => p.id === id);
    if (at < 0) data.profiles.push(profile); else data.profiles[at] = profile;
    return profile;
  }));
}
function cleanChoices(scene: SceneConfig,raw: unknown): Record<string,string> {
  if (raw == null) return {};
  demand(typeof raw === "object" && !Array.isArray(raw),"选项格式不对");
  const out: Record<string,string> = {};
  for (const [key,value] of Object.entries(raw as Record<string,unknown>)) {
    demand(Object.hasOwn(scene.vocab,key),`没有「${key}」这个选项字段`);
    if (value == null || value === "") continue;
    demand(typeof value === "string","选项格式不对");
    demand(scene.vocab[key].includes(value as string),`「${value}」不在${scene.fieldLabels[key] ?? key}的词表里`);
    out[key] = value as string;
  }
  return out;
}
function cleanFreeform(scene: SceneConfig,raw: unknown): Record<string,string> {
  if (raw == null) return {};
  demand(typeof raw === "object" && !Array.isArray(raw),"文本格式不对");
  const allowed = new Set(scene.freeformFields.map(f => f.key));
  const out: Record<string,string> = {};
  for (const [key,value] of Object.entries(raw as Record<string,unknown>)) {
    demand(allowed.has(key),`没有「${key}」这个文本字段`);
    demand(typeof value === "string","文本格式不对");
    if ((value as string).trim()) out[key] = (value as string).trim();
  }
  return out;
}
export function createItem(ownerId: string,input: Partial<ItemInput>,now: Date): Result<Item> {
  return attempt(() => store.transaction(data => {
    demand(data.profiles.some(p => p.id === ownerId),"先建一张信息卡再发条目");
    const scene = getScene(String(input.scene ?? "")); demand(scene,"场景不对");
    const choices = cleanChoices(scene!,input.choices); demand(choices.kind,"先选类型");
    const freeform = cleanFreeform(scene!,input.freeform);
    demand(input.side === "supply" || input.side === "demand","方向必须是 supply 或 demand");
    const side = input.side!;
    const peopleMax = input.payload?.peopleMax;
    demand(scene!.key === "group" || peopleMax == null,"资源条目请使用数量，人数上限只用于组队招募");
    if (scene!.peopleMax && side === "supply") demand(peopleMax != null,"拉人组队要先填人数上限");
    const item: Item = {
      id: newId("it"), scene: scene!.key, side, whenStart: String(input.whenStart ?? ""),
      whenEnd: String(input.whenEnd ?? ""), area: input.area ?? null,
      placeId: typeof input.placeId === "number" ? input.placeId : null,
      placeName: (input.placeName ?? "").trim(), choices, freeform,
      payload: peopleMax != null ? { peopleMax } : {}, randomOptIn: input.randomOptIn === true,
      state: "open", owner: ownerId, createdAt: now.toISOString(),
      ...(input.matching !== undefined ? { matching: parseMatchingSpec(input.matching,scene!.key,choices.kind,side) } : {}),
    };
    const error = validateItem(item); demand(!error,error ?? "");
    if (item.matching?.roles?.length && side === "supply" && peopleMax != null)
      demand(item.matching.roles.reduce((n,r) => n + r.count,0) <= peopleMax,"各角色招募人数之和不能超过招募名额");
    data.items.push(item);
    return item;
  }));
}
function occupied(data: RenheData,item: Item) {
  const links = store.acceptedFor(data,item.id);
  demand(links.every(i => i.quantity == null || (Number.isInteger(i.quantity) && i.quantity > 0)),
    "已确认记录的占用数量无效，请先核对数据，已停止分配");
  return {
    profiles: store.acceptedProfiles(data,item.id),
    quantity: links.reduce((sum,i) => sum + (i.quantity ?? 1),0),
    roles: links.reduce<Record<string,number>>((out,i) => {
      if (i.matchedRoleId) out[i.matchedRoleId] = (out[i.matchedRoleId] ?? 0) + 1; return out;
    },{}),
  };
}
function sameOpportunity(data: RenheData,a: Item,b: Item,ignoreId?: string): boolean {
  return data.interests.some(i => i.id !== ignoreId && (i.state === "pending" || i.state === "accepted") && (
    (i.fromItemId === a.id && i.toProfileId === b.owner) ||
    (i.toItemId === a.id && i.fromProfileId === b.owner) ||
    (i.fromItemId === b.id && i.toProfileId === a.owner) ||
    (i.toItemId === b.id && i.fromProfileId === a.owner)));
}
export function toCandidate(item: Item,data = store.readSnapshot(),other?: Item,ignoreId?: string): Candidate {
  let occupancy: ReturnType<typeof occupied>;
  try { occupancy = occupied(data,item); }
  catch { occupancy = { profiles: [],quantity: Number.NaN,roles: {} }; }
  const profile = data.profiles.find(p => p.id === item.owner);
  return {
    item, profile: profile ?? { ...GONE,id: item.owner }, profileAvailable: Boolean(profile),
    acceptedCount: occupancy.profiles.length, acceptedProfileIds: occupancy.profiles,
    reservedQuantity: occupancy.quantity, roleCounts: occupancy.roles,
    hasExistingInterest: other ? sameOpportunity(data,item,other,ignoreId) : false,
  };
}
function capacityView(data: RenheData,item: Item) {
  const c = toCandidate(item,data);
  if (!Number.isFinite(c.reservedQuantity)) return { slotsLeft: null,confirmedCount: c.acceptedCount,targetPeople: null,quantityLeft: null };
  let spec: ReturnType<typeof specFor>;
  try { spec = specFor(item); } catch {
    // 引擎会将此条目标为 H_DATA；容量未知不能阻断其他正常候选。
    return { slotsLeft: null,confirmedCount: c.acceptedCount,targetPeople: null,quantityLeft: null };
  }
  return {
    slotsLeft: slotsLeft(item,c.acceptedCount),
    confirmedCount: c.acceptedCount,
    targetPeople: item.side === "supply" && spec.strategy === "shared_intent" && item.payload.peopleMax != null
      ? item.payload.peopleMax + 1 : null,
    quantityLeft: item.side === "supply" && spec.strategy === "supply_demand"
      ? Math.max(0,(spec.quantity ?? 1) - (c.reservedQuantity ?? 0)) : null,
  };
}
export async function matchFor(ownerId: string,itemId: string,now: Date,provider: SemanticProvider): Promise<Result<MatchView>> {
  try {
    const data = store.readSnapshot();
    const item = data.items.find(i => i.id === itemId);
    if (!item) return fail("条目不存在");
    if (item.owner !== ownerId) return fail("只能看自己条目的匹配结果");
    const base = toCandidate(item,data);
    const cands = data.items.filter(i => i.scene === item.scene && i.id !== item.id).map(i => toCandidate(i,data,item));
    const byId = new Map(cands.map(c => [c.item.id,c]));
    const results = await match(item.scene,base,cands,{ now, similarity: provider.similarity, semanticLabel: provider.label });
    return ok({ item, expired: isExpired(item,now), semanticLabel: provider.label,
      ...capacityView(data,item),
      results: results.map(r => { const c = byId.get(r.candidateId)!;
        return { ...r,candidate: c.item,profile: gated(data,ownerId,c.profile),...capacityView(data,c.item) }; }),
    });
  } catch (error) { return fail(error instanceof Error ? error.message : "匹配暂时不可用"); }
}
function opportunity(a: Item,b: Item): Item { return a.side === "supply" ? a : b.side === "supply" ? b : a; }
function pendingStatus(data: RenheData,interest: Interest,from: Item,to: Item,now: Date):
  Pick<InterestView,"pendingAvailability" | "pendingMessage"> {
  if (interest.state !== "pending") return {};
  if (isExpired(from,now) || isExpired(to,now)) return {
    pendingAvailability: "expired",pendingMessage: "该申请关联的时段已过期，暂不能确认；可由发起人撤回申请。",
  };
  const evaluation = evaluatePair(toCandidate(from,data,to,interest.id),toCandidate(to,data,from,interest.id),now);
  const block = evaluation.block;
  if (!block) {
    if (interest.matchedRoleId && evaluation.matchedRoleId !== interest.matchedRoleId) {
      const host = opportunity(from,to);
      const originalRole = specFor(host).roles?.find(r => r.id === interest.matchedRoleId);
      const full = originalRole && (occupied(data,host).roles[originalRole.id] ?? 0) >= originalRole.count;
      return full ? {
        pendingAvailability: "full",pendingMessage: "原申请角色当前没有名额；可等待该角色名额释放，或由发起人撤回后另行申请。",
      } : {
        pendingAvailability: "ineligible",pendingMessage: "当前角色匹配条件已变化，与原申请角色不一致；可由发起人撤回后重新申请，等待对方人工确认。",
      };
    }
    return { pendingAvailability: "available",pendingMessage: "申请已提交，等待被申请方人工确认；待确认申请不占名额。" };
  }
  if (block.code === "H_FULL" &&
      ((from.side === "demand" && store.acceptedProfiles(data,from.id).length > 0) ||
       (to.side === "demand" && store.acceptedProfiles(data,to.id).length > 0))) return {
    pendingAvailability: "ineligible",pendingMessage: block.detail + " 当前申请尚未确认，可由发起人撤回。",
  };
  if (["H_FULL","H_ROLE_FULL","H_QUANTITY"].includes(block.code)) return {
    pendingAvailability: "full",pendingMessage: block.detail + " 本申请仍为待处理且不占名额，可等待释放或由发起人撤回。",
  };
  return {
    pendingAvailability: ["H_STATE","H_STATE_OWN"].includes(block.code) ? "closed" : "ineligible",
    pendingMessage: block.detail + " 当前申请暂不能确认，可由发起人撤回。",
  };
}
function interestView(data: RenheData,viewerId: string,interest: Interest,now = new Date()): InterestView {
  const fromItem = data.items.find(i => i.id === interest.fromItemId);
  const toItem = data.items.find(i => i.id === interest.toItemId);
  demand(fromItem && toItem,"申请对应的条目缺失");
  const profile = (id: string) => gated(data,viewerId,data.profiles.find(p => p.id === id) ?? { ...GONE,id });
  return {
    ...interest, relationship: interest.relationship ?? relationshipFor(opportunity(fromItem!,toItem!)),
    quantity: interest.quantity ?? 1, fromItem: fromItem!,toItem: toItem!,
    fromProfile: profile(interest.fromProfileId),toProfile: profile(interest.toProfileId),
    ...pendingStatus(data,interest,fromItem!,toItem!,now),
    walkMinutes: interest.state === "accepted" ? walkMinutesBetween(fromItem!,toItem!) : null,
  };
}
function refreshState(data: RenheData,item: Item): void {
  if (item.state !== "open" && item.state !== "matched") return;
  const occupancy = occupied(data,item);
  const spec = specFor(item);
  const full = item.side === "demand" ? occupancy.profiles.length > 0 :
    spec.strategy === "supply_demand" ? occupancy.quantity >= (spec.quantity ?? 1) :
    item.payload.peopleMax != null ? occupancy.profiles.length >= item.payload.peopleMax : occupancy.profiles.length > 0;
  item.state = full ? "matched" : "open";
}
function createInTransaction(data: RenheData,fromProfileId: string,fromItemId: string,toItemId: string,now: Date,via: InterestVia): InterestView {
  const from = data.items.find(i => i.id === fromItemId);
  const to = data.items.find(i => i.id === toItemId);
  demand(from && to,"条目不存在");
  demand(from!.owner === fromProfileId,"只能用自己发的条目去申请");
  demand(to!.owner !== fromProfileId,"不能申请自己的条目");
  demand(from!.scene === to!.scene,"不同场景的条目不能互相申请");
  demand(data.profiles.some(p => p.id === from!.owner) && data.profiles.some(p => p.id === to!.owner),"对接双方需要有效信息卡");
  demand(!sameOpportunity(data,from!,to!),"已经申请过这条了，或同一用户已申请/加入此机会");
  demand(isLive(from!,now),"你的条目已结束或过期，不能再申请");
  if (via === "random") demand(from!.randomOptIn && to!.randomOptIn,"双方都要勾选快捷推荐");
  const evaluation = evaluatePair(toCandidate(from!,data,to),toCandidate(to!,data,from),now);
  demand(!evaluation.block,evaluation.block?.detail ?? "");
  const host = opportunity(from!,to!);
  const need = from!.side === "demand" ? from! : to!;
  const interest: Interest = {
    id: newInterestId(),fromItemId,toItemId,fromProfileId,toProfileId: to!.owner,
    state: "pending",via,createdAt: now.toISOString(),decidedAt: null,
    relationship: relationshipFor(host),matchedRoleId: evaluation.matchedRoleId,
    quantity: specFor(host).strategy === "supply_demand" ? specFor(need).quantity ?? 1 : 1,
  };
  data.interests.push(interest);
  return interestView(data,fromProfileId,interest,now);
}
export function createInterest(fromProfileId: string,fromItemId: string,toItemId: string,now: Date): Result<InterestView> {
  return attempt(() => store.transaction(d => createInTransaction(d,fromProfileId,fromItemId,toItemId,now,"manual")));
}
export function decideInterest(profileId: string,interestId: string,decision: "accepted" | "declined",now: Date): Result<InterestView> {
  return attempt(() => store.transaction(data => {
    const interest = data.interests.find(i => i.id === interestId); demand(interest,"申请不存在");
    demand(interest!.toProfileId === profileId,"只有被申请的一方能决定");
    demand(interest!.state === "pending","这条申请已经处理过了");
    demand(decision === "accepted" || decision === "declined","决定只能是 accepted 或 declined");
    if (decision === "accepted") {
      const from = data.items.find(i => i.id === interest!.fromItemId);
      const to = data.items.find(i => i.id === interest!.toItemId);
      demand(from && to,"条目不存在");
      demand(data.profiles.some(p => p.id === from!.owner) && data.profiles.some(p => p.id === to!.owner),"对接双方需要有效信息卡");
      demand(!sameOpportunity(data,from!,to!,interestId),"同一用户已经申请或加入此机会");
      const evaluation = evaluatePair(toCandidate(from!,data,to!,interestId),toCandidate(to!,data,from!,interestId),now);
      demand(!evaluation.block,evaluation.block?.detail ?? "");
      if (interest!.matchedRoleId) demand(evaluation.matchedRoleId === interest!.matchedRoleId,"原申请角色已满或条件发生变化，请重新申请");
      interest!.matchedRoleId = evaluation.matchedRoleId;
      interest!.relationship = relationshipFor(opportunity(from!,to!));
      const need = from!.side === "demand" ? from! : to!;
      interest!.quantity = specFor(opportunity(from!,to!)).strategy === "supply_demand" ? specFor(need).quantity ?? 1 : 1;
      interest!.state = "accepted"; interest!.decidedAt = now.toISOString();
      refreshState(data,from!); refreshState(data,to!);
    } else { interest!.state = "declined"; interest!.decidedAt = now.toISOString(); }
    return interestView(data,profileId,interest!,now);
  }));
}
/** pending 由发起人撤回；accepted 任一方退出，释放双方占用并撤销该关系的联系方式授权。 */
export function withdrawInterest(profileId: string,interestId: string,now: Date): Result<InterestView> {
  return attempt(() => store.transaction(data => {
    const interest = data.interests.find(i => i.id === interestId); demand(interest,"申请不存在");
    demand(interest!.fromProfileId === profileId || interest!.toProfileId === profileId,"只能取消或退出自己的关系");
    demand(interest!.state === "pending" || interest!.state === "accepted","这条申请已经结束");
    if (interest!.state === "pending") demand(interest!.fromProfileId === profileId,"只有发起人能取消申请；接收方可婉拒");
    interest!.state = interest!.state === "pending" ? "cancelled" : "left";
    interest!.decidedAt = now.toISOString();
    for (const id of [interest!.fromItemId,interest!.toItemId]) {
      const item = data.items.find(i => i.id === id); if (item) refreshState(data,item);
    }
    return interestView(data,profileId,interest!,now);
  }));
}
export function changeItemState(ownerId: string,itemId: string,target: "open" | "handed_off" | "cancelled",now: Date): Result<Item> {
  return attempt(() => store.transaction(data => {
    const item = data.items.find(i => i.id === itemId); demand(item,"条目不存在");
    demand(item!.owner === ownerId,"只能改自己的条目");
    demand(["open","handed_off","cancelled"].includes(target),"状态不对");
    if (target === "open") {
      demand(item!.state !== "open","已经是进行中");
      demand(item!.state !== "cancelled","已取消的条目不能重开，请重新发布");
      demand(!isExpired(item!,now),"时间已过的条目不能重新开放");
      const occupancy = occupied(data,item!);
      const spec = specFor(item!);
      const full = item!.side === "demand" ? occupancy.profiles.length > 0 :
        spec.strategy === "supply_demand" ? occupancy.quantity >= (spec.quantity ?? 1) :
        item!.payload.peopleMax != null ? occupancy.profiles.length >= item!.payload.peopleMax : occupancy.profiles.length > 0;
      demand(!full,"已有有效对接占满名额，不能重新开放；请先退出相应关系");
      item!.state = "open";
    } else {
      demand(item!.state !== target,target === "handed_off" ? "已经是已交接" : "已经取消");
      demand(item!.state !== "cancelled","已取消的条目不能变更");
      item!.state = target;
      const affected = new Set<string>();
      for (const i of data.interests) {
        if (i.fromItemId !== itemId && i.toItemId !== itemId) continue;
        if (i.state === "pending" || (target === "cancelled" && i.state === "accepted")) {
          i.state = "cancelled"; i.decidedAt = now.toISOString();
          affected.add(i.fromItemId); affected.add(i.toItemId);
        }
      }
      for (const id of affected) { const other = data.items.find(i => i.id === id); if (other) refreshState(data,other); }
    }
    return item!;
  }));
}
/** 兼容旧 random 端点：选择一位合格且同意快捷推荐的候选，仅创建待确认申请。 */
export async function randomPair(profileId: string,itemId: string,now: Date,provider: SemanticProvider): Promise<Result<InterestView>> {
  try {
  const started = Date.now();
  const item = store.getItem(itemId);
  if (!item) return fail("条目不存在");
  if (item.owner !== profileId) return fail("只能给自己的条目配对");
  if (!item.randomOptIn) return fail("这条没勾随机组队（快捷推荐）");
  if (specFor(item).strategy !== "shared_intent") return fail("快捷推荐只适用于共同意愿活动");
  if (!isLive(item,now)) return fail("你的条目已结束或过期");
  const view = await matchFor(profileId,itemId,now,provider);
  if (!view.ok) return view;
  for (const row of view.value.results.filter(r => r.verdict === "match" && r.candidate.randomOptIn)) {
    const freshNow = new Date(now.getTime() + Date.now() - started);
    const result = attempt(() => store.transaction(d => createInTransaction(d,profileId,itemId,row.candidate.id,freshNow,"random")));
    if (result.ok) return result;
  }
  return fail("现在没有合适的随机队友（快捷推荐对象）：对方也需勾选，并满足活动条件");
  } catch (error) { return fail(error instanceof Error ? error.message : "快捷推荐暂时不可用"); }
}
export function inboxFor(profileId: string,now = new Date()): InboxView {
  const data = store.readSnapshot();
  const mine = data.interests.filter(i => (i.fromProfileId === profileId || i.toProfileId === profileId) &&
    data.items.some(t => t.id === i.fromItemId) && data.items.some(t => t.id === i.toItemId));
  const order = (a: Interest,b: Interest) => (a.state === "pending" ? 0 : 1) - (b.state === "pending" ? 0 : 1) ||
    b.createdAt.localeCompare(a.createdAt);
  let unavailableCount = data.interests.filter(i => (i.fromProfileId === profileId || i.toProfileId === profileId)).length - mine.length;
  // 时间戳相同按快照中的追加顺序，后创建的先显示。
  const views = (entries: Interest[]) => entries.reverse().sort(order).flatMap(i => {
    try { return [interestView(data,profileId,i,now)]; } catch { unavailableCount++; return []; }
  });
  const incoming = views(mine.filter(i => i.toProfileId === profileId));
  const outgoing = views(mine.filter(i => i.fromProfileId === profileId));
  return { incoming,outgoing,unavailableCount };
}
