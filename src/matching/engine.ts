/**
 * V0.2：公共资格检查 → 场景策略 → 低权重文本辅助 → 确定性排序。
 * 每个策略的权重独立；分数只用于内部排序，不是成功概率。
 */
import { isExpired, validateItem, type Item } from "./item";
import type { Profile } from "./profile";
import { getScene } from "./scenes";
import { relationshipFor, specFor, type EffectiveSpec } from "./spec";
import type { FitMode, StrategyKey } from "./strategy-types";
import { LEXICAL } from "./semantic";
import { checkLocation, checkTime } from "./strategies/common";
import { initial, stop, type Evaluation, type PairContext } from "./strategies/types";
import { supplyDemand } from "./strategies/supply-demand";
import { sharedIntent } from "./strategies/shared-intent";
import { organizationRole } from "./strategies/organization-role";

export type Candidate = {
  item: Item; profile: Profile;
  /** 当前条目已确认的不同对方 Profile 数；不能直接拿记录条数代替。 */
  acceptedCount: number;
  acceptedProfileIds?: string[];
  reservedQuantity?: number;
  roleCounts?: Record<string,number>;
  hasExistingInterest?: boolean;
  profileAvailable?: boolean;
};
export type MatchContext = {
  now: Date; similarity: (a:string,b:string)=>number|Promise<number>; semanticLabel: string;
};
export type Reason = { code:string;label:string;delta:number;detail:string;source:"rule"|"semantic" };
export type Block = {code:string;label:string;detail:string};
export type MatchResult = {
  candidateId:string;verdict:"match"|"blocked";score:number;reasons:Reason[];blockedBy:Block|null;
  strategy:StrategyKey;fitMode?:FitMode;matchedRoleId?:string;matchedTags:string[];
  optionalMismatches:string[];recommendationStatus:"recommended"|"needs_confirmation"|"blocked";
};
/** 保留 export 名称兼容调用者；这里只标记文本辅助上限，不再有通用固定权重。 */
export const WEIGHT = { semantic:5 } as const;

export function slotsLeft(item:Item,acceptedCount:number):number|null {
  if(item.side!=="supply"||item.payload.peopleMax==null)return null;
  return Math.max(0,item.payload.peopleMax-acceptedCount);
}
/** 只比较机会内容，不把个人简介/专业当作“需求满足”的证据。 */
export function matchText(item:Item,_profile:Profile):string {
  return [item.matching?.topic,item.matching?.goal,item.freeform?.description]
    .filter(v=>typeof v==="string"&&v.trim()).join(" ").trim();
}
function exhausted(c:Candidate,s:EffectiveSpec):boolean {
  if(c.item.side==="demand")return c.acceptedCount>0;
  if(s.strategy==="supply_demand")return (s.quantity??1)-(c.reservedQuantity??c.acceptedCount)<=0;
  return (slotsLeft(c.item,c.acceptedCount)??(1-c.acceptedCount))<=0;
}
function fullBlock(person:Candidate,s:EffectiveSpec):Block {
  if (person.item.side==="demand") return stop("H_FULL","已有有效确认",
    "该参与者已确认一项对接，当前参与条目不能重复占位；如需变更，请先退出原关系。");
  if (s.strategy==="supply_demand") return stop("H_FULL","资源已分配",
    "该资源已分配完，暂不能确认对接；可以稍后查看是否有数量释放。");
  const relationship=relationshipFor(person.item);
  const name=relationship==="membership" ? "该社团本轮" :
    relationship==="team_membership" ? "该项目团队" : "该活动";
  return stop("H_FULL","招募已满",`${name}招募名额已满，暂不能确认${relationship==="participation"?"参加":"加入"}；可以稍后查看是否有名额释放。`);
}
function commonBlock(c:PairContext):Block|null {
  const a=c.base.item,b=c.cand.item;
  if(a.id===b.id||a.owner===b.owner)return stop("H_SELF","自己","不能匹配自己发布的条目");
  if(a.scene!==b.scene)return stop("H_SCENE","场景不同","不同场景的条目不能对接");
  for(const person of [c.base,c.cand]){
    if(validateItem(person.item)||!person.item.payload||typeof person.item.payload!=="object")
      return stop("H_DATA","数据无效","条目基础字段无效");
    const start=new Date(person.item.whenStart).getTime(),end=new Date(person.item.whenEnd).getTime();
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||!Number.isFinite(c.now.getTime())||
       !Number.isInteger(person.acceptedCount)||person.acceptedCount<0)
      return stop("H_DATA","数据无效","时间或人数记录无效，暂不参与匹配");
    if(person.reservedQuantity!=null&&(!Number.isInteger(person.reservedQuantity)||person.reservedQuantity<0))
      return stop("H_DATA","数量记录无效","已占用数量必须为非负有限整数");
    if(person.roleCounts!=null&&(typeof person.roleCounts!=="object"||Array.isArray(person.roleCounts)||
      Object.values(person.roleCounts).some(n=>!Number.isInteger(n)||n<0)))
      return stop("H_DATA","角色记录无效","角色占用必须为非负有限整数");
    if(person.profileAvailable===false||!person.profile?.id||!person.profile.name?.trim())return stop("H_PROFILE","个人卡缺失","条目的发布人资料已不可用");
  }
  if(isExpired(a,c.now))return stop("H_EXPIRED_OWN","这条已过期","你的条目已过期，匹配已停止");
  if(exhausted(c.base,c.a))return fullBlock(c.base,c.a);
  if(a.state!=="open")return stop("H_STATE_OWN","这条已结束","你的条目已结束或取消，不能继续匹配");
  if(isExpired(b,c.now))return stop("H_EXPIRED","对方已过期","对方条目已经过期");
  if(exhausted(c.cand,c.b))return fullBlock(c.cand,c.b);
  if(b.state!=="open")return stop("H_STATE","对方已结束","对方条目已经结束或取消");
  if(c.base.hasExistingInterest||c.cand.hasExistingInterest||
     c.base.acceptedProfileIds?.includes(b.owner)||c.cand.acceptedProfileIds?.includes(a.owner))
    return stop("H_DUPLICATE","已有申请或成员关系","同一人不能重复申请或重复占用同一机会");
  if(c.a.strategy!==c.b.strategy)return stop("H_STRATEGY","策略不一致","两个条目采用不同的主要匹配策略");
  const peerIntent=c.a.strategy==="shared_intent"&&a.side==="demand"&&b.side==="demand";
  if(a.side===b.side&&!peerIntent)return stop("H_SIDE","方向不兼容","需要一方提供机会、一方参与；不会合并两个发起的活动");
  if(a.choices.kind!==b.choices.kind||c.a.scenarioId!==c.b.scenarioId)
    return stop("H_KIND","种类不同",`你是“${a.choices.kind}”，对方是“${b.choices.kind}”`);
  if(c.a.willingness==="not_interested"||c.b.willingness==="not_interested")
    return stop("H_INTENT","没有本次参与意愿","兴趣或能力相似不能替代本次明确的参与意愿");
  return checkTime(c)??checkLocation(c);
}
/** 同步完整判断，供推荐、创建申请、确认事务复用；不在此做 IO。 */
export function evaluatePair(base:Candidate,cand:Candidate,now:Date):Evaluation {
  let a:EffectiveSpec,b:EffectiveSpec;
  try { a=specFor(base.item);b=specFor(cand.item); }
  catch(error){
    const e=initial("supply_demand");
    e.block=stop("H_DATA","数据无效",error instanceof Error?error.message:"条目结构化资料无效");
    return e;
  }
  const overlap=Math.max(0,Math.floor((Math.min(new Date(base.item.whenEnd).getTime(),new Date(cand.item.whenEnd).getTime())-
    Math.max(new Date(base.item.whenStart).getTime(),new Date(cand.item.whenStart).getTime(),now.getTime()))/60000));
  const c:PairContext={base,cand,a,b,overlap,now};
  let block:Block|null;
  try {block=commonBlock(c);}
  catch {return {...initial(a.strategy,a.fitMode),block:stop("H_DATA","数据无效","条目基础字段结构无效")};}
  if(block)return {...initial(a.strategy,a.fitMode),block};
  let e:Evaluation;
  try {
    switch(a.strategy){
      case "supply_demand":e=supplyDemand(c);break;
      case "shared_intent":e=sharedIntent(c);break;
      case "organization_role_fit":e=organizationRole(c);break;
    }
  } catch {
    return {...initial(a.strategy,a.fitMode),block:stop("H_DATA","资料无效","候选资料结构无效，暂不参与推荐")};
  }
  if(a.legacy||b.legacy)e.optionalMismatches.push("含旧版条目：结构化条件不完整，需人工核对");
  const commitmentA=base.item.choices.commitment,commitmentB=cand.item.choices.commitment;
  if(commitmentA&&commitmentB&&commitmentA!==commitmentB)e.optionalMismatches.push("声明的投入频率或周期不同，需进一步确认");
  if(a.willingness==="maybe"||b.willingness==="maybe")e.optionalMismatches.push("本次参与意愿尚待确认");
  e.matchedTags=[...new Set(e.matchedTags)];
  e.optionalMismatches=[...new Set(e.optionalMismatches)];
  return e;
}
export function incompatibility(base:Candidate,cand:Candidate,now:Date):Block|null {
  return evaluatePair(base,cand,now).block;
}
async function auxiliary(base:Candidate,cand:Candidate,ctx:MatchContext,weight:number):Promise<Reason> {
  const a=matchText(base.item,base.profile),b=matchText(cand.item,cand.profile);
  if(!a||!b)return {code:"R_SEMANTIC",label:"辅助文字",delta:0,detail:"至少一方没写机会描述，未使用文本相似",source:"semantic"};
  let raw:number,label=ctx.semanticLabel;
  try {raw=await ctx.similarity(a,b);}
  catch {raw=LEXICAL.similarity(a,b) as number;label=LEXICAL.label+"（推理失败后回退）";}
  const sim=Number.isFinite(raw)?Math.max(0,Math.min(1,raw)):0;
  return {code:"R_SEMANTIC",label:"辅助文字",delta:Math.round(sim*weight),
    detail:`${label}；仅比较机会内容，辅助权重上限 ${weight}，不证明能力或履约`,source:"semantic"};
}
export async function match(sceneKey:string,base:Candidate,candidates:Candidate[],ctx:MatchContext):Promise<MatchResult[]> {
  if(!getScene(sceneKey))throw new Error(`未知场景: ${sceneKey}`);
  const results:MatchResult[]=[];
  for(const cand of candidates){
    const e=evaluatePair(base,cand,ctx.now);
    const reasons=e.block?[]:[...e.reasons,await auxiliary(base,cand,ctx,e.textWeight)];
    results.push({candidateId:cand.item.id,verdict:e.block?"blocked":"match",score:reasons.reduce((s,r)=>s+r.delta,0),
      reasons,blockedBy:e.block,strategy:e.strategy,fitMode:e.fitMode,matchedRoleId:e.matchedRoleId,
      matchedTags:e.matchedTags,optionalMismatches:e.optionalMismatches,
      recommendationStatus:e.block?"blocked":e.optionalMismatches.length?"needs_confirmation":"recommended"});
  }
  return results.sort((a,b)=>{
    if(a.verdict!==b.verdict)return a.verdict==="match"?-1:1;
    return b.score-a.score||(a.candidateId<b.candidateId?-1:a.candidateId>b.candidateId?1:0);
  });
}
