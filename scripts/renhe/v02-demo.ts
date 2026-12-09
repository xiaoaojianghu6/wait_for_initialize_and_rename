/**
 * V0.2 五个业务模式的可运行演示。数据仅写入临时目录，退出后删除。
 * node_modules/.bin/tsx scripts/renhe/v02-demo.ts
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Item, SceneKey, Side } from "../../src/matching/item";
import type { RelationshipKind } from "../../src/matching/strategy-types";
import type { Result } from "../../src/matching/service";
import { parseMatchingSpec } from "../../src/matching/spec";
import { LEXICAL } from "../../src/matching/semantic";
import { hasContact } from "../../src/matching/views";

const directory = mkdtempSync(join(tmpdir(), "renhe-v02-demo-"));
process.env.RENHE_DATA_DIR = directory;
// 必须在设置临时目录之后导入任何存储/服务模块。
const store = await import("../../src/matching/store");
const service = await import("../../src/matching/service");
const now = new Date();
const start = new Date(now.getTime() + 24 * 3600_000).toISOString();
const end = new Date(now.getTime() + 26 * 3600_000).toISOString();
function must<T>(r: Result<T>): T {
  assert.ok(r.ok, !r.ok ? r.error : "");
  return r.value;
}
function post(owner: string, scene: SceneKey, kind: string, side: Side, fields: Record<string, unknown>): Item {
  return must(service.createItem(owner, {
    scene, side, whenStart: start, whenEnd: end, area: "east",
    choices: { kind }, freeform: { description: "V0.2 业务模式演示，资料均为虚构" },
    payload: scene === "group" && side === "supply" ? {peopleMax: 2} : {},
    matching: parseMatchingSpec({version:2,willingness:"interested",...fields},scene,kind,side),
  },now));
}
async function example(
  title: string, scene: SceneKey, kind: string, offer: Record<string,unknown>,
  applicant: Record<string,unknown>, relationship: RelationshipKind, index: number,
) {
  const owner = "demo-owner-" + index, member = "demo-member-" + index;
  must(service.saveProfile({id:owner,name:"发布者"+index,contact:"虚构联系 "+owner},now));
  must(service.saveProfile({id:member,name:"参与者"+index,contact:"虚构联系 "+member,
    major: index === 5 ? "材料科学（专业不用于筛选）" : ""},now));
  const opportunity = post(owner,scene,kind,"supply",offer);
  const person = post(member,scene,kind,"demand",applicant);
  const view = must(await service.matchFor(owner,opportunity.id,now,LEXICAL));
  const recommendation = view.results.find(r=>r.candidate.id === person.id);
  assert.equal(recommendation?.verdict,"match",title);
  assert.ok(recommendation);
  assert.equal(hasContact(recommendation.profile),false);
  console.log("\n" + title + " [" + recommendation.strategy + "]");
  for(const reason of recommendation.reasons.filter(r=>r.delta>0)) console.log("  " + reason.detail);
  const request = must(service.createInterest(member,person.id,opportunity.id,now));
  assert.equal(request.state,"pending");
  assert.equal(hasContact(request.toProfile),false,"申请不得直接解锁对方联系方式");
  const accepted = must(service.decideInterest(owner,request.id,"accepted",now));
  assert.equal(accepted.state,"accepted");
  assert.equal(accepted.relationship,relationship);
  assert.ok(hasContact(accepted.fromProfile) && hasContact(accepted.toProfile));
  console.log("  人工确认后：" + accepted.relationship + "，联系方式解锁");
}
try {
  store.replaceAll({items:[],profiles:[],interests:[]});
  await example("1. 供需：借羽毛球拍","pair","借东西",
    {resourceId:"羽毛球拍",quantity:2},{resourceId:"羽毛球拍",quantity:1},"exchange",1);
  await example("2. 共同意愿：周末羽毛球","group","羽毛球",
    {preferences:["休闲练习"]},{preferences:["休闲练习"]},"participation",2);
  await example("3. 兴趣适配：摄影社普通成员","group","社团招新",
    {organizationName:"摄影社",dailyActivities:"校园摄影与作品交流",interestIds:["摄影"]},
    {interestIds:["摄影"]},"membership",3);
  await example("4. 角色适配：宣传设计","group","社团部门招募",
    {organizationName:"摄影社",department:"宣传部",roles:[{
      id:"role:designer",count:1,duties:"制作宣传海报",
      requiredSkills:[{id:"skill:graphic-design",minLevel:2}],optionalSkills:[],
    }]},
    {willingRoleIds:["role:designer"],skills:[{id:"skill:graphic-design",level:2}]},"membership",4);
  await example("5. 能力互补：机器人项目 ROS2 角色","group","机器人竞赛",
    {goal:"实现机器人自主导航",stage:"原型开发",roles:[{
      id:"role:ros",count:1,duties:"ROS2 节点与导航集成",
      requiredSkills:[{id:"skill:ros2",minLevel:2}],optionalSkills:["skill:cpp"],
    }]},
    {willingRoleIds:["role:ros"],skills:[{id:"skill:ros2",level:3},{id:"skill:cpp",level:2}],
      evidence:[{kind:"project",description:"自报：独立完成 ROS2 小车建图导航"}]},"team_membership",5);
  console.log("\n五个子场景均完成推荐 → pending → 人工接受。没有外部模型、没有改写默认 data/。");
} finally {
  rmSync(directory,{recursive:true,force:true});
}
