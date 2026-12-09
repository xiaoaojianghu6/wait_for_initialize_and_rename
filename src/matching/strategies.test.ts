import assert from "node:assert/strict";
import { test } from "node:test";
import { match, type Candidate, type MatchContext, type MatchResult } from "./engine";
import type { Item, SceneKey, Side } from "./item";
import type { Profile } from "./profile";
import { parseMatchingSpec, specFor, relationshipFor } from "./spec";
import { templateFor } from "./scenes/templates";

const NOW = new Date("2026-12-08T12:00:00+08:00");
const SATURDAY_START = "2026-12-12T14:00:00+08:00";
const SATURDAY_END = "2026-12-12T16:00:00+08:00";
const CTX: MatchContext = { now: NOW, similarity: () => 1, semanticLabel: "test-perfect-text" };

function person(id: string, over: Partial<Profile> = {}): Profile {
  return { id, name: id, grade: "", gender: "", major: "", intro: "",
    tags: [], contact: "demo-contact", createdAt: NOW.toISOString(), ...over };
}
function candidate(id: string, scene: SceneKey, kind: string, side: Side,
  fields: Record<string, unknown> = {}, over: Partial<Item> = {}, card: Partial<Profile> = {}): Candidate {
  const item: Item = {
    id, scene, side, owner: "p-" + id, whenStart: SATURDAY_START, whenEnd: SATURDAY_END,
    area: "east", placeId: null, placeName: "", choices: { kind }, freeform: {},
    payload: scene === "group" && side === "supply" ? { peopleMax: 4 } : {},
    randomOptIn: false, state: "open", createdAt: NOW.toISOString(),
    matching: parseMatchingSpec({ version: 2, willingness: "interested", ...fields }, scene, kind, side),
    ...over,
  };
  return { item, profile: person(item.owner, card), acceptedCount: 0 };
}
const rows = (a: Candidate, c: Candidate[], ctx = CTX) => match(a.item.scene, a, c, ctx);
const result = (all: MatchResult[], id: string) => {
  const r = all.find(r => r.candidateId === id);
  assert.ok(r, `没有返回候选 ${id}`);
  return r;
};
const accept = (all: MatchResult[], id: string) => assert.equal(result(all,id).verdict, "match", id);
const block = (all: MatchResult[], id: string) => assert.equal(result(all,id).verdict, "blocked", id);

test("供需：羽毛球拍需求只推荐提供者，不推荐另一个需求", async () => {
  const want = candidate("want","pair","借东西","demand",{ resourceId: "羽毛球拍", quantity: 2 });
  const offer = candidate("offer","pair","借东西","supply",{ resourceId: "羽毛球拍", quantity: 2 });
  const otherWant = candidate("other-want","pair","借东西","demand",{ resourceId: "羽毛球拍", quantity: 2 });
  const wrongResource = candidate("wrong-resource","pair","借东西","supply",{ resourceId: "篮球", quantity: 2 });
  const all = await rows(want,[offer,otherWant,wrongResource]);
  accept(all, "offer"); block(all, "other-want"); block(all,"wrong-resource");
  assert.equal(result(all,"offer").strategy,"supply_demand");
});

test("供需：时间不合、资源借出、数量不足、需求过期均不可被满文本分覆盖", async () => {
  const want = candidate("want","pair","借东西","demand",{ resourceId: "羽毛球拍", quantity: 2 });
  const time = candidate("time","pair","借东西","supply",{ resourceId: "羽毛球拍", quantity: 2 },
    { whenStart: "2026-12-13T14:00:00+08:00", whenEnd: "2026-12-13T16:00:00+08:00" });
  const lent = candidate("lent","pair","借东西","supply",{ resourceId: "羽毛球拍", quantity: 2 },{ state: "handed_off" });
  const short = candidate("short","pair","借东西","supply",{ resourceId: "羽毛球拍", quantity: 1 });
  let similarityCalls = 0;
  const all = await rows(want,[time,lent,short], { ...CTX, similarity: () => { similarityCalls++; return 1; } });
  for (const c of [time,lent,short]) block(all,c.item.id);
  assert.equal(similarityCalls,0,"硬性不合格候选不应调用文本通道");
  const expired = { ...want, item: { ...want.item, whenEnd: "2026-12-08T11:00:00+08:00",
    whenStart: "2026-12-08T10:00:00+08:00" } };
  block(await rows(expired,[candidate("valid","pair","借东西","supply",{resourceId:"羽毛球拍",quantity:2})]),"valid");
});

test("供需：占用数量要扣减，场地容量与完整需求时段是硬约束", async () => {
  const want = candidate("want","pair","借东西","demand",{ resourceId: "羽毛球拍", quantity: 2 });
  const used: Candidate = { ...candidate("used","pair","借东西","supply",{ resourceId: "羽毛球拍", quantity: 3 }),
    reservedQuantity: 2 };
  block(await rows(want,[used]),"used");
  const roomNeed = candidate("room-need","venue","会议室","demand",
    { participants: 10, timeRule: "cover", durationMinutes: 120 });
  const tiny = candidate("tiny","venue","会议室","supply",{ resourceCapacity: 2 });
  const brief = candidate("brief","venue","会议室","supply",{ resourceCapacity: 20 },
    { whenStart: "2026-12-12T15:00:00+08:00" });
  const suitable = candidate("suitable","venue","会议室","supply",{ resourceCapacity: 20 });
  const all = await rows(roomNeed,[tiny,brief,suitable]);
  block(all,"tiny"); block(all,"brief"); accept(all,"suitable");
});

test("共同意愿：两个都想打羽毛球的人可互相发现，只有周日或不想参与的人被过滤", async () => {
  const a = candidate("a","group","羽毛球","demand");
  const b = candidate("b","group","羽毛球","demand");
  const sunday = candidate("sunday","group","羽毛球","demand",{},
    { whenStart: "2026-12-13T14:00:00+08:00", whenEnd: "2026-12-13T16:00:00+08:00" });
  const likesButUnwilling = candidate("unwilling","group","羽毛球","demand",
    { interestIds: ["interest:badminton"], willingness: "not_interested" },{},
    { tags: ["羽毛球"], intro: "非常喜欢羽毛球，和你描述完全相同" });
  const all = await rows(a,[b,sunday,likesButUnwilling]);
  accept(all,"b"); block(all,"sunday"); block(all,"unwilling");
  assert.equal(result(all,"b").strategy,"shared_intent");
});

test("共同意愿：明确水平限制与活动满员优先，默认活动不要求技能", async () => {
  const host = candidate("host","group","羽毛球","supply",{ levelRule: "at_least", requiredLevel: 2 });
  const novice = candidate("novice","group","羽毛球","demand",{ level: 1 });
  const experienced = candidate("experienced","group","羽毛球","demand",{ level: 3 });
  const all = await rows(host,[novice,experienced]);
  block(all,"novice"); accept(all,"experienced");
  const general = candidate("general","group","羽毛球","supply",{ levelRule: "any" });
  accept(await rows(general,[novice]),"novice");
  const full = { ...host, acceptedCount: 4 };
  block(await rows(novice,[full]),"host");
});

test("共同意愿：明确区域与参与形式限制优先于共同兴趣", async () => {
  const host = candidate("host","group","羽毛球","supply",
    { sameAreaOnly: true, requiredPreferences: ["休闲练习"] });
  const wrongArea = candidate("west","group","羽毛球","demand",{ preferences: ["休闲练习"] },{ area: "west" });
  const competitive = candidate("competitive","group","羽毛球","demand",{ preferences: ["比赛"] });
  const suitable = candidate("suitable","group","羽毛球","demand",{ preferences: ["休闲练习"] });
  const all = await rows(host,[wrongArea,competitive,suitable]);
  block(all,"west"); block(all,"competitive"); accept(all,"suitable");
});

test("共同意愿：只有显式要求相近时比较本人水平，缺少最低门槛不能静默放行", async () => {
  const host = candidate("host","group","羽毛球","supply",{levelRule:"similar",level:1});
  const close = candidate("close","group","羽毛球","demand",{level:2});
  const far = candidate("far","group","羽毛球","demand",{level:3});
  const all = await rows(host,[close,far]);
  accept(all,"close"); block(all,"far");
  assert.throws(()=>parseMatchingSpec({version:2,willingness:"interested",levelRule:"at_least"},"group","羽毛球","supply"), /水平/);
});

test("兴趣适配：普通摄影社招募不要求器材与经验，专业不同不排除，没意愿不能靠专业加分", async () => {
  const club = candidate("club","group","社团招新","supply",{
    interestIds: ["interest:photography"], organizationName: "摄影社", dailyActivities: "每周校园摄影交流" });
  const novice = candidate("novice","group","社团招新","demand",{ interestIds: ["摄影"] });
  const computing = candidate("computing","group","社团招新","demand",{ interestIds: ["摄影"] },{},
    { major: "计算机", intro: "长期喜欢摄影，没有专业设备" });
  const unwilling = candidate("unwilling","group","社团招新","demand",
    { interestIds: ["摄影"], willingness: "not_interested" },{}, { major: "摄影" });
  const all = await rows(club,[novice,computing,unwilling]);
  accept(all,"novice"); accept(all,"computing"); block(all,"unwilling");
  assert.equal(result(all,"novice").fitMode,"interest_fit");
  assert.equal(relationshipFor(club.item),"membership");
});

const designRole = { id: "role:designer", duties: "为社团活动制作宣传海报", count: 1,
  requiredSkills: [{ id: "skill:graphic-design", minLevel: 2 }], optionalSkills: [] };
test("角色适配：设计能力与承担该角色的意愿必须同时满足", async () => {
  const department = candidate("department","group","社团部门招募","supply",{
    organizationName: "摄影社", department: "宣传部", roles: [designRole] });
  const designer = candidate("designer","group","社团部门招募","demand",{
    willingRoleIds: ["role:designer"], skills: [{ id:"skill:graphic-design", level:2 }] });
  const hobbyist = candidate("hobbyist","group","社团部门招募","demand",{
    interestIds: ["interest:photography"], willingRoleIds: ["role:designer"] });
  const unwillingRole = candidate("unwilling-role","group","社团部门招募","demand",{
    skills: [{ id:"skill:graphic-design", level:3 }], willingRoleIds: ["role:photographer"] });
  const all = await rows(department,[designer,hobbyist,unwillingRole]);
  accept(all,"designer"); block(all,"hobbyist"); block(all,"unwilling-role");
  assert.equal(result(all,"designer").matchedRoleId,"role:designer");
  assert.ok(result(all,"designer").matchedTags.includes("skill:graphic-design"));
});

const rosRole = { id: "role:ros", duties: "实现 ROS2 节点与机器人软件集成", count: 1,
  requiredSkills: [{ id:"skill:ros2", minLevel:2 }], optionalSkills: ["skill:cpp"] };
test("能力互补：ROS2 实际能力优先于机械相似背景，非计算机专业仍可满足角色", async () => {
  const project = candidate("project","group","机器人竞赛","supply",{
    goal:"完成自主导航机器人", roles:[rosRole], directionIds:["direction:robotics"], stage:"原型开发" },{},
    { major:"机械工程", intro:"擅长机械结构设计，团队已有机械成员" });
  const software = candidate("software","group","机器人竞赛","demand",{
    willingRoleIds:["role:ros"], skills:[{id:"skill:ros2",level:3},{id:"skill:cpp",level:3}] });
  const mechanical = candidate("mechanical","group","机器人竞赛","demand",{
    willingRoleIds:["role:mechanical"], skills:[{id:"skill:mechanical-design",level:3}] },{},
    {major:"机械工程",intro:"擅长机械结构设计，团队已有机械成员"});
  const nonComputing = candidate("non-computing","group","机器人竞赛","demand",{
    willingRoleIds:["role:ros"], skills:[{id:"skill:ros2",level:3}],
    evidence:[{kind:"project",description:"独立完成 ROS2 差速车建图与导航"}] },{},{major:"材料科学"});
  const all = await rows(project,[software,mechanical,nonComputing]);
  accept(all,"software"); accept(all,"non-computing"); block(all,"mechanical");
  assert.equal(result(all,"non-computing").matchedRoleId,"role:ros");
  assert.equal(relationshipFor(project.item),"team_membership");
  const majorChanged = {...nonComputing,profile:{...nonComputing.profile,major:"计算机"}};
  assert.deepEqual(await rows(project,[nonComputing]),await rows(project,[majorChanged]),
    "单独改变专业不得改变能力结论或排序");
});

test("简介提及 ROS2 不能代替能力声明，已满角色不能继续推荐", async () => {
  const project = candidate("project","group","机器人竞赛","supply",{goal:"完成机器人",roles:[rosRole]});
  const onlyText = candidate("only-text","group","机器人竞赛","demand",{willingRoleIds:["role:ros"]},{},
    {intro:"ROS2 ROS2 ROS2，我的专业是计算机"});
  block(await rows(project,[onlyText]),"only-text");
  const capable = candidate("capable","group","机器人竞赛","demand",
    {willingRoleIds:["role:ros"],skills:[{id:"skill:ros2",level:3}]});
  const filled: Candidate = {...project,roleCounts:{"role:ros":1}};
  block(await rows(filled,[capable]),"capable");
});

test("本次机会明确调低的能力声明优先于个人卡旧能力，不能取最高级绕过门槛", async () => {
  const project = candidate("project","group","机器人竞赛","supply",{goal:"完成机器人",roles:[rosRole]});
  const currentBeginner = candidate("beginner","group","机器人竞赛","demand",
    {willingRoleIds:["role:ros"],skills:[{id:"skill:ros2",level:1}]},{},
    {abilities:{skills:[{id:"skill:ros2",level:3}]}});
  block(await rows(project,[currentBeginner]),"beginner");
});

test("损坏的占用数量不能绕过资源可用性检查", async () => {
  const want = candidate("want","pair","借东西","demand",{resourceId:"羽毛球拍",quantity:1});
  for(const invalid of [Number.NaN,-1,Infinity]) {
    const offer:Candidate = {...candidate("offer","pair","借东西","supply",{resourceId:"羽毛球拍",quantity:1}),reservedQuantity:invalid};
    block(await rows(want,[offer]),"offer");
  }
});

test("多个子模式：兴趣主模式也不能覆盖额外角色模式中的必要能力", async () => {
  const club = candidate("club","group","社团招新","supply",{
    fitMode:"interest_fit",additionalFitModes:["role_fit"],interestIds:["interest:photography"],roles:[designRole]});
  const designer = candidate("designer","group","社团招新","demand",{
    interestIds:["摄影"],willingRoleIds:["role:designer"],skills:[{id:"skill:graphic-design",level:2}]});
  const hobbyist = candidate("hobbyist","group","社团招新","demand",{
    interestIds:["摄影"],willingRoleIds:["role:designer"]});
  const all = await rows(club,[designer,hobbyist]);
  accept(all,"designer");block(all,"hobbyist");
  assert.equal(result(all,"designer").fitMode,"interest_fit");
});

test("旧条目仍可读但不凭文字补造能力，新旧资料不完整时诚实标为待确认", async () => {
  const old = candidate("old","group","社团招新","demand");
  delete old.item.matching;
  old.profile.tags = ["摄影"];
  old.profile.intro = "会 ROS2 与平面设计";
  const spec = specFor(old.item);
  assert.equal(spec.strategy,"organization_role_fit");
  assert.equal(spec.legacy,true);
  assert.ok(!spec.skills?.length);
  const club = candidate("club","group","社团招新","supply",{interestIds:["摄影"]});
  const [r] = await rows(club,[old]);
  assert.equal(r.verdict,"match");
  assert.equal(r.recommendationStatus,"needs_confirmation");
});

test("旧数据的三场景映射保持存在，不把一次参与当组织成员", () => {
  assert.equal(templateFor("pair","借东西")?.strategy,"supply_demand");
  assert.equal(templateFor("group","看电影")?.relationship,"participation");
  assert.equal(templateFor("group","社团招新")?.relationship,"membership");
  assert.equal(templateFor("group","竞赛组队")?.relationship,"team_membership");
  assert.equal(templateFor("venue","羽毛球")?.strategy,"supply_demand");
});

test("结构化输入的枚举必须是字符串，不能用数组或对象冒充", () => {
  assert.throws(() => parseMatchingSpec({version:2,willingness:["interested"]},"group","羽毛球","demand"), /意愿/);
  assert.throws(() => parseMatchingSpec({version:2,willingness:"interested",levelRule:["any"]},"group","羽毛球","supply"), /水平/);
  assert.throws(() => parseMatchingSpec({version:2,willingness:"interested",strategy:"supply_demand"},"group","羽毛球","demand"), /策略/);
});

test("相似函数运行期失败不会使整个匹配失败，解释与总分可复算", async () => {
  const a = candidate("a","pair","借东西","demand",{resourceId:"羽毛球拍"});
  const b = candidate("b","pair","借东西","supply",{resourceId:"羽毛球拍"});
  a.item.freeform={description:"想借羽毛球拍"};b.item.freeform={description:"可借羽毛球拍"};
  const [r] = await rows(a,[b],{...CTX,similarity:()=>{throw new Error("model inference failed");}});
  assert.equal(r.verdict,"match");
  assert.ok(Number.isFinite(r.score));
  assert.equal(r.score,r.reasons.reduce((s,v)=>s+v.delta,0));
  for(const reason of r.reasons){assert.ok(reason.code);assert.ok(reason.detail);}
});
