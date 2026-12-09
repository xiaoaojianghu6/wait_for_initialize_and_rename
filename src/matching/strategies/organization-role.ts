import { addArea,addInterests,addIntent,addTime,intersect,traits } from "./common";
import { tagLabel } from "../taxonomy";
import { initial,reason,stop,type PairContext } from "./types";
export function organizationRole(c:PairContext) {
  const offerIsBase=c.base.item.side==="supply";
  const offer=offerIsBase ? c.base:c.cand, person=offerIsBase ? c.cand:c.base;
  const os=offerIsBase ? c.a:c.b, ps=offerIsBase ? c.b:c.a;
  const mode=os.fitMode ?? "interest_fit";
  const e=initial("organization_role_fit",mode);
  e.textWeight=2;
  const modes=[mode,...(os.additionalFitModes ?? [])];
  const applicant=traits(person,ps);
  // 兴趣主模式把“已声明但无交集”和“尚未填写”分开；不以经验或专业作门槛。
  const targetInterests=os.interestIds ?? [];
  if (mode==="interest_fit" && targetInterests.length && applicant.interestIds.length &&
      !intersect(targetInterests,applicant.interestIds).length) {
    e.block=stop("H_INTEREST","兴趣无交集",
      `已声明的兴趣与招募方向（${targetInterests.map(tagLabel).join("、")}）没有交集，未列入兴趣主推荐`);
    return e;
  }
  const needRole=modes.some(m=>m==="role_fit"||m==="capability_complementarity");
  if (os.minHoursPerWeek != null) {
    if (applicant.hoursPerWeek != null && applicant.hoursPerWeek<os.minHoursPerWeek) {
      e.block=stop("H_HOURS","投入不足",`要求每周至少 ${os.minHoursPerWeek} 小时`); return e;
    }
    if (applicant.hoursPerWeek == null) e.optionalMismatches.push(`每周至少 ${os.minHoursPerWeek} 小时的投入尚待确认`);
  }
  let requiredCount=0,optionalRatio=0,explicitRole=false;
  if (needRole && os.roles?.length) {
    const claims=new Map(applicant.skills.map(s=>[s.id,s.level]));
    const roles=os.roles.filter(r=>(offer.roleCounts?.[r.id] ?? 0)<r.count)
      .filter(r=>!applicant.willingRoleIds.length||applicant.willingRoleIds.includes(r.id))
      .filter(r=>r.requiredSkills.every(s=>(claims.get(s.id) ?? 0)>=s.minLevel))
      .sort((x,y)=>{
        const value=(r:typeof x)=>r.requiredSkills.length*100 +
          r.optionalSkills.filter(s=>claims.has(s)).length;
        return value(y)-value(x)||x.id.localeCompare(y.id,"en");
      });
    const chosen=roles[0];
    if (!chosen) {
      const anyAvailable=os.roles.some(r=>(offer.roleCounts?.[r.id] ?? 0)<r.count);
      const anyWilling=os.roles.some(r=>!applicant.willingRoleIds.length||applicant.willingRoleIds.includes(r.id));
      e.block=stop(!anyAvailable?"H_ROLE_FULL":!anyWilling?"H_ROLE_INTENT":"H_SKILL",
        !anyAvailable?"角色已满":!anyWilling?"不愿承担所需角色":"必要能力不满足",
        !anyAvailable?"所需角色名额已满":!anyWilling?"候选明确选择的意愿角色不含当前所需角色":"没有任何剩余角色的全部必要技能达到自报要求");
      return e;
    }
    e.matchedRoleId=chosen.id;
    e.matchedTags.push(chosen.id,...chosen.requiredSkills.map(s=>s.id),...chosen.optionalSkills.filter(s=>claims.has(s)));
    requiredCount=chosen.requiredSkills.length;
    optionalRatio=chosen.optionalSkills.length ? chosen.optionalSkills.filter(s=>claims.has(s)).length/chosen.optionalSkills.length : 0;
    explicitRole=applicant.willingRoleIds.includes(chosen.id);
    if (!explicitRole) e.optionalMismatches.push(`是否愿意承担“${tagLabel(chosen.id)}”仍需确认`);
    for (const s of chosen.optionalSkills.filter(s=>!claims.has(s))) e.optionalMismatches.push(`未声明可选技能：${tagLabel(s)}`);
    e.reasons.push(reason("R_ROLE","可承担角色",mode==="interest_fit"?0:(explicitRole?(mode==="capability_complementarity"?20:25):0),
      explicitRole ? `候选表达愿意承担“${tagLabel(chosen.id)}”` : `候选技能可对应“${tagLabel(chosen.id)}”，角色意愿待确认`));
    e.reasons.push(reason("R_REQUIRED_SKILLS","必要能力",mode==="interest_fit"?0:(requiredCount?(mode==="capability_complementarity"?50:40):0),
      requiredCount ? `自报能力满足该角色全部必要技能：${chosen.requiredSkills.map(s=>`${tagLabel(s.id)}（至少 ${s.minLevel} 级）`).join("、")}；尚未核验` : "该角色未设置必要技能，不据此宣称专业能力合格"));
    e.reasons.push(reason("R_OPTIONAL_SKILLS","加分能力",mode==="interest_fit"?0:Math.round(optionalRatio*15),
      optionalRatio ? "自报能力还覆盖部分可选技能" : "没有已确认的额外技能覆盖"));
  } else if (needRole) {
    e.optionalMismatches.push("旧招募未结构化填写角色与技能，不能判断能力互补");
    e.reasons.push(reason("R_ROLE_UNKNOWN","角色待补充",0,"旧条目保留候选发现，不从专业或简介推断能力"));
  }
  if (mode==="interest_fit") {
    if (targetInterests.length) addInterests(e,c,40);
    else {
      e.reasons.push(reason("R_INTEREST","招募兴趣未知",0,"招募方未填写兴趣方向，暂不能判断共同兴趣"));
      e.optionalMismatches.push("招募方未填写兴趣方向，需要补充后确认共同兴趣");
    }
    addIntent(e,c,25); addTime(e,c,15); addArea(e,c,8);
    const commitment=offer.item.choices.commitment, otherCommit=person.item.choices.commitment;
    const matched=Boolean(commitment&&otherCommit&&commitment===otherCommit);
    e.reasons.push(reason("R_COMMITMENT","持续参与",matched?10:0,matched?"双方声明的参与频率/周期一致":"持续参与周期尚需确认"));
    if (!matched) e.optionalMismatches.push("持续参与周期尚未确认");
  } else {
    addTime(e,c,mode==="capability_complementarity"?8:10);
    addArea(e,c,mode==="capability_complementarity"?3:5);
    e.reasons.push(reason("R_EVIDENCE","能力资料",applicant.evidence.length?(mode==="capability_complementarity"?2:3):0,
      applicant.evidence.length?"候选提供了自述经历或作品线索，尚未核验":"未提供能力经历或作品线索"));
    if (modes.includes("interest_fit")) addInterests(e,c,0);
  }
  return e;
}
