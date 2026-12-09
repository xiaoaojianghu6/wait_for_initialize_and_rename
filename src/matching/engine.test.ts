import assert from "node:assert/strict";
import { test } from "node:test";
import { match, slotsLeft, type Candidate, type MatchContext, type MatchResult } from "./engine";
import type { Item } from "./item";
import type { Profile } from "./profile";
import { getScene,listScenes } from "./scenes";
import { LEXICAL } from "./semantic";
const NOW=new Date("2026-12-08T00:00:00+08:00");
function item(over:Partial<Item>):Item {
  return { id:"x",scene:"pair",side:"supply",whenStart:"2026-12-09T18:00:00+08:00",whenEnd:"2026-12-09T20:00:00+08:00",
    area:"east",placeId:1,placeName:"东九楼",choices:{kind:"失物招领"},freeform:{description:"捡到一把黑色雨伞"},
    payload:{},randomOptIn:false,state:"open",owner:"p-x",createdAt:NOW.toISOString(),...over };
}
function cand(over:Partial<Item>,p:Partial<Profile>={},acceptedCount=0):Candidate {
  const it=item({owner:`p-${over.id??"x"}`,...over});
  return {item:it,acceptedCount,profile:{id:it.owner,name:"测试",grade:"大三",gender:"不填",major:"计算机",
    intro:"喜欢羽毛球",tags:["羽毛球"],contact:"测试",createdAt:NOW.toISOString(),...p}};
}
const ctx:MatchContext={now:NOW,similarity:LEXICAL.similarity,semanticLabel:LEXICAL.label};
const sim=(n:number):MatchContext=>({...ctx,similarity:()=>n});
const run=(base:Candidate,cands:Candidate[],c=ctx)=>match(base.item.scene,base,cands,c);
const pick=(rows:MatchResult[],id:string)=>rows.find(r=>r.candidateId===id)!;

test("供需方向相同被拦",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b"})]);
  assert.equal(r.blockedBy?.code,"H_SIDE");assert.equal(r.score,0);
});
test("时间窗首尾相接仍不满足共同时间",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand",whenStart:"2026-12-09T20:00:00+08:00",whenEnd:"2026-12-09T21:00:00+08:00"})]);
  assert.equal(r.blockedBy?.code,"H_TIME");
});
test("种类不同被拦，解释包含实际种类",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand",choices:{kind:"代取快递"}})]);
  assert.equal(r.blockedBy?.code,"H_KIND");assert.match(r.blockedBy!.detail,/失物招领.*代取快递/);
});
test("对方已撮合、已交接或取消都不再推荐",async()=>{
  for(const state of ["matched","handed_off","cancelled"] as const){
    const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand",state})]);
    assert.equal(r.blockedBy?.code,"H_STATE");
  }
});
test("对方过期被拦",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand",whenStart:"2026-12-07T18:00:00+08:00",whenEnd:"2026-12-07T20:00:00+08:00"})]);
  assert.equal(r.blockedBy?.code,"H_EXPIRED");
});
test("组队供应侧名额已满被拦",async()=>{
  const [r]=await run(cand({id:"a",scene:"group",side:"demand",choices:{kind:"看电影"}}),
    [cand({id:"b",scene:"group",choices:{kind:"看电影"},payload:{peopleMax:2}},{},2)]);
  assert.equal(r.blockedBy?.code,"H_FULL");
});
test("当前条目过期时全部停止推荐",async()=>{
  const base=cand({id:"a",whenStart:"2026-12-07T18:00:00+08:00",whenEnd:"2026-12-07T20:00:00+08:00"});
  for(const r of await run(base,[cand({id:"b",side:"demand"}),cand({id:"c",side:"demand"})]))assert.equal(r.blockedBy?.code,"H_EXPIRED_OWN");
});
test("排除同条目和同一个人的不同条目",async()=>{
  const a=cand({id:"a"});
  assert.equal((await run(a,[cand({id:"a",side:"demand"})]))[0].blockedBy?.code,"H_SELF");
  assert.equal((await run(a,[cand({id:"b",side:"demand",owner:a.item.owner})]))[0].blockedBy?.code,"H_SELF");
});
test("理由来自真实计算，总分严格等于各分项之和",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand"})]);
  assert.equal(r.verdict,"match");assert.equal(r.blockedBy,null);
  for(const reason of r.reasons){
    assert.ok(reason.code&&reason.label&&reason.detail);assert.ok(Number.isInteger(reason.delta));
    assert.ok(["rule","semantic"].includes(reason.source));
  }
  assert.equal(r.score,r.reasons.reduce((s,x)=>s+x.delta,0));
  assert.equal(r.strategy,"supply_demand");assert.equal(r.recommendationStatus,"needs_confirmation");
});
test("供需区域分与缺失说明采用该策略自己的权重",async()=>{
  const rows=await run(cand({id:"a"}),[
    cand({id:"same",side:"demand"}),cand({id:"cross",side:"demand",area:"west"}),cand({id:"unknown",side:"demand",area:null}),
  ],sim(0));
  const area=(id:string)=>pick(rows,id).reasons.find(r=>r.code==="R_AREA")!.delta;
  assert.equal(area("same"),20);assert.equal(area("cross"),-10);assert.equal(area("unknown"),0);
  assert.ok(pick(rows,"unknown").optionalMismatches.some(s=>s.includes("区域")));
});
test("旧投入选项差异诚实标为待确认，不复用通用选项分",async()=>{
  const base=cand({id:"a",scene:"group",choices:{kind:"看电影",commitment:"一次"}});
  const [r]=await run(base,[cand({id:"b",scene:"group",side:"demand",choices:{kind:"看电影",commitment:"长期"}})]);
  assert.equal(r.verdict,"match");
  assert.ok(r.optionalMismatches.some(s=>s.includes("投入")));
  assert.equal(r.reasons.some(s=>s.code.startsWith("R_CHOICE_")),false);
});
test("供需类型满足生成规则理由，而非对kind重复加通用选项分",async()=>{
  const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand"})],sim(0));
  assert.equal(r.reasons.filter(x=>x.code.startsWith("R_CHOICE")).length,0);
  assert.ok(r.reasons.some(x=>x.code==="R_RESOURCE"&&x.delta>0));
});
test("时间按未来共同可用比例评分，短交集小于完整交集",async()=>{
  const base=cand({id:"a"});
  const [partial]=await run(base,[cand({id:"b",side:"demand",whenStart:"2026-12-09T19:50:00+08:00",whenEnd:"2026-12-09T21:00:00+08:00"})],sim(0));
  const [full]=await run(base,[cand({id:"c",side:"demand"})],sim(0));
  const p=partial.reasons.find(r=>r.code==="R_OVERLAP")!,f=full.reasons.find(r=>r.code==="R_OVERLAP")!;
  assert.equal(p.delta,3);assert.equal(f.delta,20);assert.match(p.detail,/10 分钟/);
});
test("辅助文本供需最多5分，对非有限相似度不产生NaN",async()=>{
  for(const [value,expected] of [[.5,3],[.494,2],[0,0],[1.7,5],[-3,0],[Number.NaN,0]]){
    const [r]=await run(cand({id:"a"}),[cand({id:"b",side:"demand"})],sim(value));
    assert.equal(r.reasons.find(x=>x.code==="R_SEMANTIC")!.delta,expected);
    assert.ok(Number.isFinite(r.score));
  }
});
test("简介相似不能代替缺失的机会描述",async()=>{
  const [r]=await run(cand({id:"a",freeform:{}},{intro:"完全相同"}),[cand({id:"b",side:"demand"},{intro:"完全相同"})],sim(1));
  assert.equal(r.reasons.find(x=>x.code==="R_SEMANTIC")!.delta,0);
});
test("详细地点仍不调用地图计算或改变纯引擎评分",async()=>{
  const rows=await run(cand({id:"a"}),[cand({id:"b",side:"demand",placeId:1}),cand({id:"c",side:"demand",placeId:999})],sim(.3));
  assert.equal(pick(rows,"b").score,pick(rows,"c").score);
});
test("文本只辅助排序，不能压倒供需区域的明确差异",async()=>{
  const rows=await run(cand({id:"a"}),[
    cand({id:"similar",side:"demand",area:"west",freeform:{description:"捡到一把黑色雨伞"}}),
    cand({id:"different",side:"demand",area:"east",freeform:{description:"文具书籍"}}),
  ]);
  assert.equal(rows[0].candidateId,"different");
  assert.ok(pick(rows,"different").score>pick(rows,"similar").score);
});
test("排序确定：可匹配优先，同分与被拦按id",async()=>{
  const rows=await run(cand({id:"a"}),[cand({id:"m",side:"demand"}),cand({id:"z"}),cand({id:"b"}),cand({id:"k",side:"demand"})],sim(0));
  assert.deepEqual(rows.map(r=>r.candidateId),["k","m","b","z"]);
});
test("相同输入重复计算完全一致",async()=>{
  const a=cand({id:"a"}),others=[cand({id:"b",side:"demand"}),cand({id:"c",side:"demand",area:"west"})];
  assert.deepEqual(await run(a,others),await run(a,others));
});
test("剩余招募名额仅适用于带上限的供应侧，最小为0",()=>{
  assert.equal(slotsLeft(item({payload:{peopleMax:4}}),1),3);
  assert.equal(slotsLeft(item({payload:{peopleMax:2}}),5),0);
  assert.equal(slotsLeft(item({}),0),null);
  assert.equal(slotsLeft(item({side:"demand",payload:{peopleMax:2}}),0),null);
});
test("保留三个场景，原型属性不能冒充场景",()=>{
  assert.deepEqual(listScenes().map(s=>s.key),["pair","group","venue"]);
  for(const name of ["nope","","toString","__proto__"])assert.equal(getScene(name),null);
});
test("未知场景报错",async()=>{
  await assert.rejects(()=>match("nope",cand({id:"a"}),[],ctx),/未知场景/);
});
test("当前条目关闭、满员、已有申请或坏时间都不继续推荐",async()=>{
  const other=cand({id:"b",side:"demand"});
  for(const a of [cand({id:"a",state:"handed_off"}),cand({id:"a",whenStart:"broken"}),{...cand({id:"a"}),acceptedCount:1}]){
    assert.equal((await run(a,[other]))[0].verdict,"blocked");
  }
  assert.equal((await run(cand({id:"a"}),[{...other,hasExistingInterest:true}]))[0].blockedBy?.code,"H_DUPLICATE");
});
