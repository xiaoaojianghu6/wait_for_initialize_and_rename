import type { Candidate } from "../engine";
import type { EffectiveSpec } from "../spec";
import { parseAbilities } from "../spec";
import { templateFor } from "../scenes/templates";
import { normalizeTag, tagLabel } from "../taxonomy";
import { AREA_LABEL } from "../zones";
import type { Abilities, SkillClaim } from "../strategy-types";
import { reason, stop, type Evaluation, type PairContext } from "./types";

export function traits(c: Candidate, s: EffectiveSpec): Required<Pick<Abilities,"interestIds"|"willingRoleIds"|"skills"|"evidence">> & {hoursPerWeek?:number} {
  const p = c.profile.abilities ? parseAbilities(c.profile.abilities) : undefined;
  const interests = new Set([...(s.interestIds ?? []),...(p?.interestIds ?? [])]);
  for (const tag of c.profile.tags ?? []) {
    try { interests.add(normalizeTag(tag,"interest")); } catch { /* display-only unknown legacy label */ }
  }
  const map = new Map<string,SkillClaim>();
  for (const skill of p?.skills ?? []) {
    if (!skill || typeof skill.id !== "string" || ![1,2,3].includes(skill.level)) continue;
    if ((map.get(skill.id)?.level ?? 0) < skill.level) map.set(skill.id,skill);
  }
  // 本次机会中的同技能声明优先，不能被个人卡的旧自报等级覆盖。
  for (const skill of s.skills ?? []) map.set(skill.id,skill);
  return {
    interestIds:[...interests],
    willingRoleIds:s.willingRoleIds?.length ? s.willingRoleIds : p?.willingRoleIds ?? [],
    skills:[...map.values()], evidence:[...(p?.evidence ?? []),...(s.evidence ?? [])],
    hoursPerWeek:s.hoursPerWeek ?? p?.hoursPerWeek,
  };
}
export const intersect = (a: string[],b: string[]) => [...new Set(a)].filter(v => b.includes(v));
export function addArea(e: Evaluation, c: PairContext, max: number, cross = 0): void {
  const a = c.base.item.area, b = c.cand.item.area;
  if (!a || !b) {
    e.reasons.push(reason("R_AREA","区域待确认",0,"至少一方未填写区域"));
    e.optionalMismatches.push("区域信息不完整，需确认地点");
  } else if (a === b) e.reasons.push(reason("R_AREA","同区",max,`双方都在${AREA_LABEL[a]}`));
  else {
    e.reasons.push(reason("R_AREA","跨区",cross,`分别在${AREA_LABEL[a]}和${AREA_LABEL[b]}，未计算实际距离`));
    e.optionalMismatches.push("区域不同，请确认能否到达");
  }
}
export function addTime(e: Evaluation,c:PairContext,max:number): void {
  const duration = Math.min(
    new Date(c.base.item.whenEnd).getTime() - Math.max(new Date(c.base.item.whenStart).getTime(),c.now.getTime()),
    new Date(c.cand.item.whenEnd).getTime() - Math.max(new Date(c.cand.item.whenStart).getTime(),c.now.getTime()),
  ) / 60000;
  const ratio = duration > 0 ? Math.min(1,c.overlap/duration) : 0;
  e.reasons.push(reason("R_OVERLAP","共同时间",Math.round(max*ratio),`未来共同可用 ${c.overlap} 分钟；尚未协商具体到场时刻`));
}
export function addIntent(e:Evaluation,c:PairContext,max:number):void {
  const explicit = c.a.willingness === "interested" && c.b.willingness === "interested";
  e.reasons.push(reason("R_INTENT","本次意愿",explicit ? max : 0,
    explicit ? "双方条目都表达了参与意愿；申请仍需对方确认" : "至少一方选择了再考虑，需要确认本次参与意愿"));
  if (!explicit) e.optionalMismatches.push("本次参与意愿尚待确认");
}
export function addInterests(e:Evaluation,c:PairContext,max:number):void {
  const ta = traits(c.base,c.a),tb = traits(c.cand,c.b);
  const offerIsBase=c.base.item.side === "supply",hasOffer=offerIsBase||c.cand.item.side === "supply";
  const offeredInterests=offerIsBase?c.a.interestIds:c.b.interestIds;
  const topicInterests=templateFor(c.base.item.scene,c.base.item.choices.kind)?.interestIds;
  const target=(hasOffer&&offeredInterests?.length?offeredInterests:topicInterests)??[];
  const participant=offerIsBase?tb:ta;
  const common=target.length
    ? (hasOffer?intersect(target,participant.interestIds):intersect(intersect(ta.interestIds,tb.interestIds),target))
    : intersect(ta.interestIds,tb.interestIds);
  const denom = Math.max(1,target.length || Math.max(ta.interestIds.length,tb.interestIds.length));
  e.reasons.push(reason("R_INTEREST","相关兴趣",Math.round(max*Math.min(1,common.length/denom)),
    common.length ? `相关兴趣：${common.map(tagLabel).join("、")}`
      : (participant.interestIds.length ? "已填写的兴趣与机会主题暂无交集；可人工评估新兴趣" : "未填写相关兴趣；未知不等于拒绝参与")));
  e.matchedTags.push(...common);
  if (!common.length) e.optionalMismatches.push(participant.interestIds.length ? "已填写兴趣与机会主题暂无交集" : "相关兴趣尚未填写");
}
export function checkLocation(c:PairContext) {
  for (const [own,other,s] of [[c.base.item,c.cand.item,c.a],[c.cand.item,c.base.item,c.b]] as const) {
    if (s.sameAreaOnly && (!own.area || !other.area)) return stop("H_AREA_UNKNOWN","地点待补充","有同区限制，双方都需填写区域");
    if (s.sameAreaOnly && own.area !== other.area) return stop("H_AREA","不满足同区限制","其中一方明确要求同区");
    if (s.acceptableAreas?.length && (!other.area || !s.acceptableAreas.includes(other.area)))
      return stop("H_AREA","不在可接受区域","对方地点不在明确填写的可接受区域内");
  }
  return null;
}
export function checkTime(c:PairContext) {
  if (c.overlap < Math.max(c.a.durationMinutes ?? 1,c.b.durationMinutes ?? 1))
    return stop("H_TIME","共同时间不足","未来共同可用时间不足以满足最短时长");
  const ordered = [c.base,c.cand] as const;
  const specs = [c.a,c.b] as const;
  if (c.a.strategy === "supply_demand") {
    const offerIndex = c.base.item.side === "supply" ? 0 : 1;
    const offer = ordered[offerIndex].item, need = ordered[1-offerIndex].item;
    if (specs.some(s => s.timeRule === "cover") &&
        new Date(need.whenStart).getTime() < c.now.getTime())
      return stop("H_TIME_STARTED","完整时段已经开始","无法从现在开始满足需求声明的完整时段");
    if (specs.some(s => s.timeRule === "cover") &&
        (new Date(offer.whenStart) > new Date(need.whenStart) || new Date(offer.whenEnd) < new Date(need.whenEnd)))
      return stop("H_TIME_COVER","时间不能覆盖","供给可用时间必须完整覆盖需求时间");
  } else {
    for (let i=0;i<2;i++) {
      if (specs[i].timeRule !== "cover") continue;
      const event = ordered[i].item, participant = ordered[1-i].item;
      if (new Date(event.whenStart).getTime() < c.now.getTime())
        return stop("H_TIME_STARTED","活动已经开始","要求全程参加的时段已经开始，请重新确认可参加的时段");
      if (new Date(participant.whenStart) > new Date(event.whenStart) || new Date(participant.whenEnd) < new Date(event.whenEnd))
        return stop("H_TIME_COVER","无法全程参加","候选可参加时间没有覆盖明确要求的完整时段");
    }
  }
  return null;
}
