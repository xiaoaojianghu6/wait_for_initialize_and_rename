import assert from "node:assert/strict";
import { after,test } from "node:test";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { match,type Candidate } from "./engine";
import { parseMatchingSpec } from "./spec";
import type { Item,SceneKey,Side } from "./item";
import type { Profile } from "./profile";
import type { Result } from "./service";

const dataDir=mkdtempSync(join(tmpdir(),"renhe-v021-matching-"));
process.env.RENHE_DATA_DIR=dataDir;
const service=await import("./service");
const store=await import("./store");
const { LEXICAL }=await import("./semantic");
after(()=>rmSync(dataDir,{recursive:true,force:true}));
const NOW=new Date("2026-12-12T08:00:00+08:00");
const START="2026-12-12T14:00:00+08:00",END="2026-12-12T17:00:00+08:00";
const perfectText={now:NOW,similarity:()=>1,semanticLabel:"full-text-test"};
function card(id:string,over:Partial<Profile>={}):Profile {
  return {id,name:id,grade:"",gender:"",major:"",intro:"",tags:[],contact:`demo-invalid-${id}`,createdAt:NOW.toISOString(),...over};
}
function candidate(id:string,kind:string,side:Side,fields:Record<string,unknown>={},p:Partial<Profile>={},scene:SceneKey="group"):Candidate {
  const item:Item={id:`item-${id}`,owner:id,scene,side,whenStart:START,whenEnd:END,area:"east",placeId:null,placeName:"",
    choices:{kind,...(scene==="group"?{commitment:"每周一次"}:{})},freeform:{description:"相同文字不能覆盖必要条件"},payload:scene==="group"&&side==="supply"?{peopleMax:4}:{},
    randomOptIn:false,state:"open",createdAt:NOW.toISOString(),
    matching:parseMatchingSpec({version:2,willingness:"interested",...fields},scene,kind,side)};
  return {item,profile:card(id,p),acceptedCount:0};
}
const club=()=>candidate("acc-s2-host","社团招新","supply",{interestIds:["摄影"],organizationName:"摄影社"},{tags:["音乐"]});
const row=async(a:Candidate,b:Candidate)=>(await match(a.item.scene,a,[b],perfectText))[0];
function must<T>(r:Result<T>):T {assert.ok(r.ok,r.ok?"":r.error);return r.value;}
function save(c:Candidate):Item {
  must(service.saveProfile(c.profile,NOW));
  const {id:_id,state:_state,createdAt:_created,...input}=c.item;
  return must(service.createItem(c.item.owner,input,NOW));
}
function reset(){store.replaceAll({items:[],profiles:[],interests:[]});}

test("ACC-P1-001：摄影新手零经验且专业不同仍在兴趣主推荐",async()=>{
  const a=candidate("acc-s2-a","社团招新","demand",{interestIds:["摄影"]},{major:"计算机",intro:"没有相机，也没有拍摄经历"});
  const result=await row(club(),a);
  assert.equal(result.verdict,"match");assert.equal(result.recommendationStatus,"recommended");
  assert.ok(result.matchedTags.includes("interest:photography"));
  assert.ok(result.reasons.some(r=>r.code==="R_INTEREST"&&r.delta>0&&r.detail.includes("摄影")));
  assert.equal(result.reasons.some(r=>r.detail.includes("计算机")),false);
});

test("ACC-P1-001：只声明音乐游戏而无摄影交集者被过滤，满文本分不能覆盖",async()=>{
  const b=candidate("acc-s2-b","社团招新","demand",{interestIds:["音乐","游戏"]},{intro:"摄影社 摄影 摄影"});
  const result=await row(club(),b);
  assert.equal(result.verdict,"blocked");assert.equal(result.blockedBy?.code,"H_INTEREST");
  assert.equal(result.recommendationStatus,"blocked");assert.equal(result.matchedTags.length,0);
  assert.equal(result.optionalMismatches.some(v=>v.includes("未知")||v.includes("尚未填写")),false);
  assert.match(result.blockedBy!.detail,/没有交集/);
});

test("ACC-P1-001：未知兴趣可待确认，相关专业和简介不补造兴趣",async()=>{
  const c=candidate("acc-s2-c","社团招新","demand",{}, {major:"摄影",intro:"摄影相关专业但还没填兴趣"});
  const result=await row(club(),c);
  assert.equal(result.verdict,"match");assert.equal(result.recommendationStatus,"needs_confirmation");
  assert.equal(result.matchedTags.includes("interest:photography"),false);
  assert.equal(result.reasons.find(r=>r.code==="R_INTEREST")!.delta,0);
  assert.ok(result.optionalMismatches.some(v=>v.includes("兴趣尚未填写")));
});

test("ACC-P1-001：明确不愿参加者仍由意愿规则硬拦",async()=>{
  const d=candidate("acc-s2-d","社团招新","demand",{interestIds:["摄影"],willingness:"not_interested"},{major:"摄影"});
  const result=await row(club(),d);
  assert.equal(result.blockedBy?.code,"H_INTENT");assert.equal(result.verdict,"blocked");
});

test("ACC-P1-001：个人卡兴趣可复用，但招募者无关兴趣不能让不符候选过关",async()=>{
  const withProfile=candidate("profile","社团招新","demand",{}, {abilities:{interestIds:["interest:photography"]}});
  assert.equal((await row(club(),withProfile)).verdict,"match");
  const music=candidate("music","社团招新","demand",{}, {tags:["音乐"]});
  assert.equal((await row(club(),music)).blockedBy?.code,"H_INTEREST");
});

test("ACC-P1-001：旧招募兴趣未知时不硬过滤，也不借无关个人标签伪造目标兴趣",async()=>{
  const old=club();delete old.item.matching;
  const music=candidate("legacy-person","社团招新","demand",{interestIds:["音乐"]});
  const result=await row(old,music);
  assert.equal(result.verdict,"match");assert.equal(result.recommendationStatus,"needs_confirmation");
  assert.equal(result.reasons.find(r=>r.code==="R_INTEREST")!.delta,0);
  assert.equal(result.matchedTags.length,0);
  assert.ok(result.optionalMismatches.some(v=>v.includes("招募方未填写兴趣方向")));
});

test("ACC-P1-001：服务层同时保留正常/未知，禁止无交集和不愿者申请",async()=>{
  reset();const h=save(club());
  const a=save(candidate("acc-s2-a","社团招新","demand",{interestIds:["摄影"]},{major:"计算机"}));
  const b=save(candidate("acc-s2-b","社团招新","demand",{interestIds:["音乐","游戏"]}));
  const c=save(candidate("acc-s2-c","社团招新","demand"));
  const d=save(candidate("acc-s2-d","社团招新","demand",{interestIds:["摄影"],willingness:"not_interested"}));
  const view=must(await service.matchFor(h.owner,h.id,NOW,LEXICAL));
  const main=view.results.filter(r=>r.verdict==="match").map(r=>r.profile.id);
  assert.deepEqual(main.sort(),["acc-s2-a","acc-s2-c"]);
  assert.equal(view.results.find(r=>r.profile.id==="acc-s2-b")!.blockedBy?.code,"H_INTEREST");
  assert.equal(view.results.find(r=>r.profile.id==="acc-s2-c")!.recommendationStatus,"needs_confirmation");
  assert.equal(view.results.find(r=>r.profile.id==="acc-s2-d")!.blockedBy?.code,"H_INTENT");
  assert.equal(service.createInterest(b.owner,b.id,h.id,NOW).ok,false);
  assert.equal(service.createInterest(d.owner,d.id,h.id,NOW).ok,false);
  assert.equal(service.createInterest(a.owner,a.id,h.id,NOW).ok,true);
  assert.equal(service.createInterest(c.owner,c.id,h.id,NOW).ok,true);
  assert.equal(store.acceptedCount(h.id),0);
});

test("P2-005：活动满员从邀请或报名方向都说清活动已满，不误称候选人名额",async()=>{
  const host=candidate("host","羽毛球","supply");host.item.payload.peopleMax=1;host.acceptedCount=1;host.item.state="matched";
  const person=candidate("applicant","羽毛球","demand");
  for (const [a,b] of [[host,person],[person,host]]) {
    const result=await row(a,b);
    assert.equal(result.blockedBy?.code,"H_FULL");
    assert.match(result.blockedBy!.detail,/该活动.*名额已满/);
    assert.doesNotMatch(result.blockedBy!.detail,/你的名额/);
    assert.match(result.blockedBy!.detail,/稍后.*名额释放/);
  }
});

test("P2-005：资源、社团、项目和参与者已有确认使用不同满额说明",async()=>{
  const resource=candidate("resource","借东西","supply",{resourceId:"球拍"},{},"pair");
  const request=candidate("resource-person","借东西","demand",{resourceId:"球拍"},{},"pair");
  resource.acceptedCount=1;resource.reservedQuantity=1;
  assert.match((await row(resource,request)).blockedBy!.detail,/该资源已分配完/);
  const org=club();org.acceptedCount=4;
  assert.match((await row(org,candidate("org-person","社团招新","demand",{interestIds:["摄影"]}))).blockedBy!.detail,/该社团本轮.*名额已满/);
  const project=candidate("project","机器人竞赛","supply",{goal:"机器人",roles:[{id:"ROS2 开发",count:4,requiredSkills:[{id:"ROS2",minLevel:1}],optionalSkills:[]}]});
  project.acceptedCount=4;
  assert.match((await row(project,candidate("project-person","机器人竞赛","demand"))).blockedBy!.detail,/该项目团队.*名额已满/);
  const person=candidate("already","羽毛球","demand");person.acceptedCount=1;
  assert.match((await row(person,candidate("other-activity","羽毛球","supply"))).blockedBy!.detail,/该参与者已确认/);
});

test("P2-008：pending派生满员提示不占位、可等释放后人工确认",()=>{
  reset();
  const h=save(candidate("activity","羽毛球","supply"));store.transaction(s=>{s.items.find(i=>i.id===h.id)!.payload.peopleMax=1;});
  const a=save(candidate("first","羽毛球","demand")),b=save(candidate("waiting","羽毛球","demand"));
  const ia=must(service.createInterest(a.owner,a.id,h.id,NOW)),ib=must(service.createInterest(b.owner,b.id,h.id,NOW));
  assert.equal(ia.pendingAvailability,"available");assert.equal(ib.pendingAvailability,"available");assert.equal(store.acceptedCount(h.id),0);
  must(service.decideInterest(h.owner,ia.id,"accepted",NOW));
  const snapshot=JSON.stringify(store.readSnapshot());
  const pending=service.inboxFor(b.owner,NOW).outgoing.find(i=>i.id===ib.id)!;
  assert.equal(pending.pendingAvailability,"full");assert.match(pending.pendingMessage!,/名额已满.*等待|名额已满.*可等待/);
  assert.match(pending.pendingMessage!,/不占名额/);assert.match(pending.pendingMessage!,/撤回/);
  assert.equal(JSON.stringify(store.readSnapshot()),snapshot,"派生状态不可写回或预留名额");
  assert.equal(store.getInterest(ib.id)!.state,"pending");
  const rejection=service.decideInterest(h.owner,ib.id,"accepted",NOW);
  assert.equal(rejection.ok,false);if(!rejection.ok)assert.match(rejection.error,/该活动.*名额已满/);
  must(service.withdrawInterest(a.owner,ia.id,NOW));
  const available=service.inboxFor(b.owner,NOW).outgoing.find(i=>i.id===ib.id)!;
  assert.equal(available.pendingAvailability,"available");
  assert.equal(store.acceptedCount(h.id),0,"退出后waiting仍只是pending");
  must(service.decideInterest(h.owner,ib.id,"accepted",NOW));
  assert.equal(store.acceptedCount(h.id),1);
  assert.equal(service.inboxFor(b.owner,NOW).outgoing[0].pendingAvailability,undefined);
});

test("P2-008：过期、关闭和另一处已确认的pending提供正确状态",()=>{
  reset();const h=save(candidate("host","羽毛球","supply")),h2=save(candidate("host2","羽毛球","supply"));
  const a=save(candidate("person","羽毛球","demand"));
  const first=must(service.createInterest(a.owner,a.id,h.id,NOW)),second=must(service.createInterest(a.owner,a.id,h2.id,NOW));
  must(service.decideInterest(h.owner,first.id,"accepted",NOW));
  const row=service.inboxFor(a.owner,NOW).outgoing.find(i=>i.id===second.id)!;
  assert.equal(row.pendingAvailability,"ineligible");assert.match(row.pendingMessage!,/该参与者已确认/);
  must(service.withdrawInterest(a.owner,first.id,NOW));
  store.transaction(s=>{s.items.find(i=>i.id===h2.id)!.state="handed_off";});
  assert.equal(service.inboxFor(a.owner,NOW).outgoing.find(i=>i.id===second.id)!.pendingAvailability,"closed");
  const after=new Date("2026-12-12T18:00:00+08:00");
  assert.equal(service.inboxFor(a.owner,after).outgoing.find(i=>i.id===second.id)!.pendingAvailability,"expired");
});

test("P2-001：共同意愿完整覆盖和最短共同时间独立执行",async()=>{
  const host=candidate("whole","羽毛球","supply",{timeRule:"cover",durationMinutes:60});
  const partial=candidate("partial","羽毛球","demand");
  partial.item.whenStart="2026-12-12T15:00:00+08:00";
  assert.equal((await row(host,partial)).blockedBy?.code,"H_TIME_COVER");
  const overlap={...host,item:{...host.item,matching:{...host.item.matching!,timeRule:"overlap" as const}}};
  assert.equal((await row(overlap,partial)).verdict,"match");
  const short=candidate("short","羽毛球","demand");short.item.whenStart="2026-12-12T16:30:00+08:00";
  assert.equal((await row(overlap,short)).blockedBy?.code,"H_TIME");
});
