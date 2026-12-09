import assert from "node:assert/strict";
import { after,test } from "node:test";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Result } from "./service";
import type { Item,ItemInput,Side } from "./item";
import type { Profile } from "./profile";
import type { InterestView } from "./views";
import { parseMatchingSpec } from "./spec";

const dir=mkdtempSync(join(tmpdir(),"renhe-v021-independent-"));
process.env.RENHE_DATA_DIR=dir;
const service=await import("./service");
const store=await import("./store");
const {LEXICAL}=await import("./semantic");
after(()=>rmSync(dir,{recursive:true,force:true}));
const NOW=new Date("2026-12-09T12:00:00+08:00");
const START="2026-12-12T14:00:00+08:00",END="2026-12-12T16:00:00+08:00";
const ZERO_MODEL={...LEXICAL,similarity:()=>0};
function must<T>(result:Result<T>):T { assert.ok(result.ok,result.ok?"":result.error);return result.value; }
function reset(){store.replaceAll({profiles:[],items:[],interests:[]});}
function card(id:string,fields:Partial<Profile>={}){
  return must(service.saveProfile({id,name:id,contact:"demo-invalid-"+id,...fields},NOW));
}
function post(owner:string,kind:string,side:Side,fields:Record<string,unknown>={},extra:Partial<ItemInput>={}):Item {
  const scene=kind==="代取快递"?"pair":"group";
  return must(service.createItem(owner,{
    scene,side,whenStart:START,whenEnd:END,area:"east",choices:{kind},freeform:{},
    payload:scene==="group"&&side==="supply"?{peopleMax:2}:{},
    matching:parseMatchingSpec({version:2,willingness:"interested",...fields},scene,kind,side),
    ...extra,
  },NOW));
}
function row(inbox:InterestView[],id:string){
  const entry=inbox.find(v=>v.id===id);
  assert.ok(entry,"申请记录不应被候选过滤或满员静默删除");
  return entry as InterestView&{pendingAvailability?:string;pendingMessage?:string};
}

test("V0.2.1独立验收：摄影新手、未知、零交集和不愿参与必须分开处理",async()=>{
  reset();card("club");
  const host=post("club","社团招新","supply",{interestIds:["摄影"]});
  card("novice",{major:"机械工程",tags:[]});
  card("unknown",{major:"摄影",tags:[]});
  card("no-overlap",{major:"摄影",tags:["音乐"]});
  card("unwilling",{major:"摄影",tags:["摄影"]});
  const novice=post("novice","社团招新","demand",{interestIds:["摄影"]});
  const unknown=post("unknown","社团招新","demand");
  const disjoint=post("no-overlap","社团招新","demand",{interestIds:["音乐","游戏"]});
  const unwilling=post("unwilling","社团招新","demand",{interestIds:["摄影"],willingness:"not_interested"});
  const view=must(await service.matchFor("club",host.id,NOW,ZERO_MODEL));
  const rows=new Map(view.results.map(v=>[v.candidate.id,v]));
  assert.equal(rows.get(novice.id)!.verdict,"match","专业或零技能不得过滤摄影新手");
  assert.ok(rows.get(novice.id)!.matchedTags.includes("interest:photography"));
  assert.equal(rows.get(unknown.id)!.verdict,"match");
  assert.equal(rows.get(unknown.id)!.recommendationStatus,"needs_confirmation");
  assert.equal(rows.get(unknown.id)!.matchedTags.includes("interest:photography"),false);
  assert.ok(rows.get(unknown.id)!.optionalMismatches.some(v=>/兴趣/.test(v)));
  assert.equal(rows.get(disjoint.id)!.verdict,"blocked","明确零交集不能作为未知资料进入推荐");
  assert.equal(rows.get(disjoint.id)!.blockedBy?.code,"H_INTEREST");
  assert.equal(rows.get(unwilling.id)!.blockedBy?.code,"H_INTENT");
  assert.equal(service.createInterest("no-overlap",disjoint.id,host.id,NOW).ok,false,
    "不能只在前端隐藏零交集，而继续允许服务申请");
});

test("V0.2.1独立验收：个人卡已知摄影兴趣有效，简介关键词或相关专业不代替兴趣",async()=>{
  reset();card("club");const host=post("club","社团招新","supply",{interestIds:["摄影"]});
  card("profile-photo",{major:"计算机",abilities:{interestIds:["摄影"]}});
  card("keyword-only",{major:"摄影",intro:"我非常熟悉摄影",tags:["音乐"]});
  const photo=post("profile-photo","社团招新","demand"),word=post("keyword-only","社团招新","demand");
  const view=must(await service.matchFor("club",host.id,NOW,{...LEXICAL,similarity:()=>1}));
  assert.equal(view.results.find(v=>v.candidate.id===photo.id)!.verdict,"match");
  assert.equal(view.results.find(v=>v.candidate.id===word.id)!.verdict,"blocked");
});

test("V0.2.1独立验收：满员pending不占位、不自动接受、不消失，退出释放后原申请可确认",()=>{
  reset();for(const id of ["host","a","b"])card(id);
  const host=post("host","羽毛球","supply",{interestIds:["羽毛球"]},{payload:{peopleMax:1}});
  const a=post("a","羽毛球","demand"),b=post("b","羽毛球","demand");
  const ia=must(service.createInterest("a",a.id,host.id,NOW));
  const ib=must(service.createInterest("b",b.id,host.id,NOW));
  assert.equal(store.acceptedCount(host.id),0);
  must(service.decideInterest("host",ia.id,"accepted",NOW));
  const pending=row(service.inboxFor("b").outgoing,ib.id);
  assert.equal(pending.state,"pending");
  assert.equal(pending.pendingAvailability,"full");
  assert.match(pending.pendingMessage??"",/满|招满/);
  assert.match(pending.pendingMessage??"",/等待|稍后|释放/);
  assert.equal("contact" in pending.toProfile,false);
  assert.equal(service.decideInterest("host",ib.id,"accepted",NOW).ok,false);
  assert.equal(store.acceptedCount(host.id),1);
  must(service.withdrawInterest("a",ia.id,NOW));
  const reopened=row(service.inboxFor("b").outgoing,ib.id);
  assert.equal(reopened.pendingAvailability,"available");
  assert.equal(reopened.state,"pending");
  const accepted=must(service.decideInterest("host",ib.id,"accepted",NOW));
  assert.equal(accepted.state,"accepted");
  assert.equal(store.acceptedCount(host.id),1);
});

test("V0.2.1独立验收：反向邀请满员时也说明活动已招满而不是候选自己的名额",()=>{
  reset();for(const id of ["host","a","b"])card(id);
  const host=post("host","羽毛球","supply",{}, {payload:{peopleMax:1}});
  const a=post("a","羽毛球","demand"),b=post("b","羽毛球","demand");
  const ia=must(service.createInterest("host",host.id,a.id,NOW));
  const ib=must(service.createInterest("host",host.id,b.id,NOW));
  must(service.decideInterest("a",ia.id,"accepted",NOW));
  const result=service.decideInterest("b",ib.id,"accepted",NOW);
  assert.equal(result.ok,false);
  if(!result.ok){assert.match(result.error,/活动.*(?:招满|满员|名额已满)/);assert.doesNotMatch(result.error,/你的名额已满/);}
  assert.equal(row(service.inboxFor("b").incoming,ib.id).state,"pending");
});

const departmentRoles=[
  {id:"role:designer",count:1,requiredSkills:[{id:"skill:graphic-design",minLevel:2}],optionalSkills:[]},
  {id:"role:writer",count:1,requiredSkills:[{id:"skill:copywriting",minLevel:2}],optionalSkills:[]},
];
const departmentSkills=[{id:"skill:graphic-design",level:2 as const},{id:"skill:copywriting",level:2 as const}];

test("V0.2.1独立验收：个人卡角色意愿或技能改变时，未满原角色不能误报为满额",()=>{
  for(const change of ["willingness","skills"]){
    reset();card("host");
    card("a",{abilities:{willingRoleIds:["role:designer","role:writer"],skills:departmentSkills}});
    const host=post("host","社团部门招募","supply",{roles:departmentRoles});
    const a=post("a","社团部门招募","demand");
    const pending=must(service.createInterest("a",a.id,host.id,NOW));
    assert.equal(pending.matchedRoleId,"role:designer");
    card("a",{abilities:change==="willingness"?
      {willingRoleIds:["role:writer"],skills:departmentSkills}:
      {willingRoleIds:["role:designer","role:writer"],skills:[departmentSkills[1]]}});
    const changed=row(service.inboxFor("a").outgoing,pending.id);
    assert.equal(store.acceptedCount(host.id),0,"原角色没有任何确认成员，仍有完整名额");
    assert.equal(changed.pendingAvailability,"ineligible");
    assert.match(changed.pendingMessage??"",/条件已变化/);
    assert.doesNotMatch(changed.pendingMessage??"",/没有名额|名额已满|等待.*释放/);
    assert.equal(changed.matchedRoleId,"role:designer","不得静默改成新的匹配角色");
    assert.equal(changed.state,"pending");
    assert.equal(service.decideInterest("host",pending.id,"accepted",NOW).ok,false);
    assert.equal(store.acceptedCount(host.id),0);
    assert.equal("contact" in changed.toProfile,false);
  }
});

test("V0.2.1独立验收：原角色实际满额时保留等待提示，释放后原申请仍可确认",()=>{
  reset();card("host");
  card("a",{abilities:{willingRoleIds:["role:designer","role:writer"],skills:departmentSkills}});
  card("b",{abilities:{willingRoleIds:["role:designer"],skills:departmentSkills}});
  const host=post("host","社团部门招募","supply",{roles:departmentRoles});
  const a=post("a","社团部门招募","demand"),b=post("b","社团部门招募","demand");
  const ia=must(service.createInterest("a",a.id,host.id,NOW));
  const ib=must(service.createInterest("b",b.id,host.id,NOW));
  must(service.decideInterest("host",ib.id,"accepted",NOW));
  const waiting=row(service.inboxFor("a").outgoing,ia.id);
  assert.equal(store.acceptedCount(host.id),1,"整个部门尚未满员，仅原申请角色已满");
  assert.equal(waiting.pendingAvailability,"full");
  assert.match(waiting.pendingMessage??"",/原申请角色当前没有名额/);
  assert.match(waiting.pendingMessage??"",/等待.*释放/);
  assert.equal(service.decideInterest("host",ia.id,"accepted",NOW).ok,false);
  assert.equal(store.getInterest(ia.id)?.state,"pending");
  must(service.withdrawInterest("b",ib.id,NOW));
  assert.equal(row(service.inboxFor("a").outgoing,ia.id).pendingAvailability,"available");
  const accepted=must(service.decideInterest("host",ia.id,"accepted",NOW));
  assert.equal(accepted.matchedRoleId,"role:designer");
  assert.equal(accepted.state,"accepted");
});

test("V0.2.1独立验收：撤回后重新申请仍为pending且人数不变",()=>{
  reset();for(const id of ["host","a"])card(id);
  const host=post("host","羽毛球","supply"),a=post("a","羽毛球","demand");
  const old=must(service.createInterest("a",a.id,host.id,NOW));
  must(service.withdrawInterest("a",old.id,NOW));
  const again=must(service.createInterest("a",a.id,host.id,NOW));
  assert.notEqual(again.id,old.id);assert.equal(again.state,"pending");
  assert.equal(store.acceptedCount(host.id),0);
  assert.equal("contact" in again.toProfile,false);
});

test("V0.2.1独立验收：活动全程覆盖与最短共同时间同时生效",async()=>{
  reset();for(const id of ["host","late","full"])card(id);
  const host=post("host","羽毛球","supply",{timeRule:"cover",durationMinutes:60});
  const late=post("late","羽毛球","demand",{}, {whenStart:"2026-12-12T15:00:00+08:00"});
  const full=post("full","羽毛球","demand");
  const view=must(await service.matchFor("host",host.id,NOW,ZERO_MODEL));
  assert.equal(view.results.find(v=>v.candidate.id===late.id)!.blockedBy?.code,"H_TIME_COVER");
  assert.equal(view.results.find(v=>v.candidate.id===full.id)!.verdict,"match");
});

test("V0.2.1独立验收：四类关系在接受和退出中保持语义，唯一有效授权退出后锁定",()=>{
  const cases=[
    {kind:"代取快递",relation:"exchange",offer:{resourceId:"快递",quantity:2,timeRule:"cover"},person:{resourceId:"快递",quantity:1}},
    {kind:"羽毛球",relation:"participation",offer:{interestIds:["羽毛球"]},person:{}},
    {kind:"社团招新",relation:"membership",offer:{interestIds:["摄影"]},person:{interestIds:["摄影"]}},
    {kind:"机器人竞赛",relation:"team_membership",offer:{goal:"校园机器人",roles:[{id:"ROS2 开发",count:1,requiredSkills:[{id:"ROS2",minLevel:2}],optionalSkills:[]}]},
      person:{willingRoleIds:["ROS2 开发"],skills:[{id:"ROS2",level:2}]}}
  ];
  for(const c of cases){
    reset();card("host");card("a");
    const host=post("host",c.kind,"supply",c.offer),a=post("a",c.kind,"demand",c.person);
    const pending=must(service.createInterest("a",a.id,host.id,NOW));
    assert.equal("contact" in pending.toProfile,false);
    assert.equal(store.acceptedCount(host.id),0);
    const accepted=must(service.decideInterest("host",pending.id,"accepted",NOW));
    assert.equal(accepted.relationship,c.relation);
    assert.equal("contact" in accepted.fromProfile,true);
    const left=must(service.withdrawInterest("a",pending.id,NOW));
    assert.equal(left.relationship,c.relation);assert.equal(left.state,"left");
    assert.equal(store.acceptedCount(host.id),0);
    assert.equal("contact" in left.toProfile,false);
  }
});

test("V0.2.1独立验收：退出一个关系不能声称撤回另一个有效关系已授予的联系方式",()=>{
  reset();for(const id of ["host","a"])card(id);
  const firstHost=post("host","羽毛球","supply"),secondHost=post("host","羽毛球","supply");
  const firstA=post("a","羽毛球","demand"),secondA=post("a","羽毛球","demand");
  const first=must(service.createInterest("a",firstA.id,firstHost.id,NOW));
  const second=must(service.createInterest("a",secondA.id,secondHost.id,NOW));
  must(service.decideInterest("host",first.id,"accepted",NOW));
  must(service.decideInterest("host",second.id,"accepted",NOW));
  const left=must(service.withdrawInterest("a",first.id,NOW));
  assert.equal("contact" in left.toProfile,true,"另一个有效已确认关系仍提供现有授权");
  must(service.withdrawInterest("a",second.id,NOW));
  assert.equal("contact" in service.profileFor("a",store.getProfile("host")!),false);
});
