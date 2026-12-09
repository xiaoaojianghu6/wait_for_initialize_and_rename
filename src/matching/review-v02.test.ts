import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Result } from "./service";
import type { ItemInput } from "./item";

const dir=mkdtempSync(join(tmpdir(),"renhe-v02-independent-"));
process.env.RENHE_DATA_DIR=dir;
const service=await import("./service");
const store=await import("./store");
const { LEXICAL }=await import("./semantic");
after(()=>rmSync(dir,{recursive:true,force:true}));
const NOW=new Date("2026-12-10T08:00:00+08:00");
const iso=(h:number)=>new Date(NOW.getTime()+h*3600000).toISOString();
function must<T>(r:Result<T>):T{assert.ok(r.ok,r.ok?"":r.error);return r.value;}
function reset(){store.replaceAll({items:[],profiles:[],interests:[]});}
function card(id:string){must(service.saveProfile({id,name:id,contact:"demo-only"},NOW));}
function group(owner:string,side:"supply"|"demand",matching?:ItemInput["matching"]){
  return must(service.createItem(owner,{scene:"group",side,whenStart:iso(1),whenEnd:iso(3),area:"east",
    choices:{kind:"看电影"},freeform:{},payload:side==="supply"?{peopleMax:2}:{},randomOptIn:true,...(matching?{matching}:{})},NOW));
}
function borrow(owner:string,side:"supply"|"demand",quantity:number){
  return must(service.createItem(owner,{scene:"pair",side,whenStart:iso(1),whenEnd:iso(3),area:"east",
    choices:{kind:"借东西"},freeform:{},matching:{version:2,scenarioId:"borrow",strategy:"supply_demand",
      willingness:"interested",resourceId:"羽毛球拍",quantity}},NOW));
}

test("独立审查：发布人资料不存在的条目不能继续推荐",async()=>{
  reset();card("host");card("gone");
  const h=group("host","supply"),gone=group("gone","demand");
  store.transaction(d=>{d.profiles=d.profiles.filter(p=>p.id!=="gone");});
  const view=must(await service.matchFor("host",h.id,NOW,LEXICAL));
  assert.equal(view.results.find(r=>r.candidate.id===gone.id)!.verdict,"blocked");
});

test("独立审查：快捷推荐对损坏匹配资料返回业务失败而非未捕获拒绝",async()=>{
  reset();card("host");
  const h=group("host","supply");
  store.transaction(d=>{d.items.find(i=>i.id===h.id)!.matching={version:99} as never;});
  await assert.doesNotReject(async()=>{
    const result=await service.randomPair("host",h.id,NOW,LEXICAL);
    assert.equal(result.ok,false);
  });
});

test("独立审查：组队人数不能附着在资源条目上制造两套容量语义",()=>{
  reset();card("owner");
  const r=service.createItem("owner",{scene:"pair",side:"supply",whenStart:iso(1),whenEnd:iso(3),area:"east",
    choices:{kind:"借东西"},freeform:{},payload:{peopleMax:1},matching:{version:2,scenarioId:"borrow",
      strategy:"supply_demand",willingness:"interested",resourceId:"羽毛球拍",quantity:3}},NOW);
  assert.equal(r.ok,false,"peopleMax 是组队招募字段，资源应使用quantity");
});

test("独立审查：单条损坏的已接受数量不能通过求和抵消而导致超分配",()=>{
  reset();card("owner");card("a");card("b");
  const offer=borrow("owner","supply",2),a=borrow("a","demand",1),b=borrow("b","demand",2);
  const pending=must(service.createInterest("a",a.id,offer.id,NOW));
  must(service.decideInterest("owner",pending.id,"accepted",NOW));
  store.transaction(d=>{d.interests.find(i=>i.id===pending.id)!.quantity=0;});
  const next=service.createInterest("b",b.id,offer.id,NOW);
  assert.equal(next.ok,false,"有accepted数量0的坏记录时应失败关闭，而非把已占用资源当作空闲");
});

test("独立审查：要求全程参加的活动开始后不能宣称候选仍能完整参加",async()=>{
  reset();card("host");card("a");
  const h=group("host","supply",{version:2,scenarioId:"movie",strategy:"shared_intent",willingness:"interested",timeRule:"cover"});
  const a=group("a","demand",{version:2,scenarioId:"movie",strategy:"shared_intent",willingness:"interested"});
  store.transaction(d=>{
    d.items.find(i=>i.id===h.id)!.whenStart=iso(-1);
    d.items.find(i=>i.id===a.id)!.whenStart=iso(-2);
  });
  const view=must(await service.matchFor("a",a.id,NOW,LEXICAL));
  assert.equal(view.results.find(r=>r.candidate.id===h.id)!.verdict,"blocked");
});

test("独立审查：同类型但明确不同主题不能宣称已确认同一件活动",async()=>{
  reset();card("host");card("a");
  const base={version:2 as const,scenarioId:"movie",strategy:"shared_intent" as const,willingness:"interested" as const,
    interestIds:["interest:movie"]};
  const h=group("host","supply",{...base,topic:"电影A"});
  const a=group("a","demand",{...base,topic:"电影B"});
  const view=must(await service.matchFor("a",a.id,NOW,LEXICAL));
  const row=view.results.find(r=>r.candidate.id===h.id)!;
  assert.equal(row.verdict,"match","不把自由文本完全相等作为硬性条件，以免误拦同义表达");
  assert.equal(row.recommendationStatus,"needs_confirmation");
  assert.ok(row.optionalMismatches.some(m=>m.includes("主题")||m.includes("同一")));
});

test("独立审查：相同的明确主题不应被误报主题冲突",async()=>{
  reset();card("host");card("a");
  const base={version:2 as const,scenarioId:"movie",strategy:"shared_intent" as const,willingness:"interested" as const,
    interestIds:["interest:movie"],topic:"同一场校园电影放映"};
  const h=group("host","supply",base),a=group("a","demand",base);
  const view=must(await service.matchFor("a",a.id,NOW,LEXICAL));
  const row=view.results.find(r=>r.candidate.id===h.id)!;
  assert.equal(row.verdict,"match");
  assert.equal(row.optionalMismatches.some(m=>m.includes("主题")||m.includes("同一")),false);
});

test("独立审查：项目以兴趣为主要策略也仍是项目团队关系",()=>{
  reset();card("project");card("a");
  const matching={version:2 as const,strategy:"organization_role_fit" as const,scenarioId:"innovation",
    fitMode:"interest_fit" as const,willingness:"interested" as const,interestIds:["interest:photography"]};
  const base={scene:"group" as const,whenStart:iso(1),whenEnd:iso(3),area:"east" as const,
    choices:{kind:"大创项目"},freeform:{},matching};
  const offer=must(service.createItem("project",{...base,side:"supply",payload:{peopleMax:2}},NOW));
  const person=must(service.createItem("a",{...base,side:"demand"},NOW));
  const pending=must(service.createInterest("a",person.id,offer.id,NOW));
  const accepted=must(service.decideInterest("project",pending.id,"accepted",NOW));
  assert.equal(accepted.relationship,"team_membership");
});

test("独立审查：普通社团使用能力互补筛选也不会变成项目团队",()=>{
  reset();card("club");card("a");
  const matching={version:2 as const,strategy:"organization_role_fit" as const,scenarioId:"club",
    fitMode:"capability_complementarity" as const,willingness:"interested" as const};
  const base={scene:"group" as const,whenStart:iso(1),whenEnd:iso(3),area:"east" as const,
    choices:{kind:"社团招新"},freeform:{}};
  const offer=must(service.createItem("club",{...base,side:"supply",payload:{peopleMax:2},
    matching:{...matching,goal:"设计社团宣传物料",roles:[{id:"role:designer",count:1,
      requiredSkills:[{id:"skill:graphic-design",minLevel:2}],optionalSkills:[]}]}},NOW));
  const person=must(service.createItem("a",{...base,side:"demand",matching:{...matching,
    willingRoleIds:["role:designer"],skills:[{id:"skill:graphic-design",level:2}]}},NOW));
  const pending=must(service.createInterest("a",person.id,offer.id,NOW));
  const accepted=must(service.decideInterest("club",pending.id,"accepted",NOW));
  assert.equal(accepted.relationship,"membership");
});
