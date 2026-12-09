/**
 * 仅初始化独立验收目录中的虚构资料；先设置 RENHE_DATA_DIR，再动态加载业务模块。
 * 用法：pnpm exec tsx docs/renhe/acceptance-v02/initialize-data.ts "$env:TEMP\renhe-acceptance-v02"
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { MatchingSpec } from "../../../src/matching/strategy-types";
import type { Result } from "../../../src/matching/service";
import type { Item, ItemInput } from "../../../src/matching/item";

const argument = process.argv[2];
if (!argument) throw new Error("必须显式提供专用临时目录，不接受默认 data 目录");
const dataDir = resolve(argument);
if (basename(dataDir) !== "renhe-acceptance-v02") {
  throw new Error("目录末级必须严格命名为 renhe-acceptance-v02");
}
if (dataDir === resolve(process.cwd(), "data")) throw new Error("禁止写入仓库 data");
const marker = join(dataDir, ".acceptance-v02");
const snapshot = join(dataDir, "renhe.json");
if (existsSync(dataDir) && !existsSync(marker) && readdirSync(dataDir).length > 0) {
  throw new Error("目标目录没有验收标识且非空，已停止；请换一个空临时目录");
}
mkdirSync(dataDir, { recursive: true });
writeFileSync(marker, "Renhe V0.2 acceptance only; fictional profiles and contacts.\n");
process.env.RENHE_DATA_DIR = dataDir;

const service = await import(pathToFileURL(resolve("src/matching/service.ts")).href);
const store = await import(pathToFileURL(resolve("src/matching/store.ts")).href);
const NOW = new Date();
function nextWindow(day: 0 | 3 | 6, startHour: number, endHour: number) {
  const chinaNow = new Date(NOW.getTime() + 8 * 3600_000);
  const offset = (day - chinaNow.getUTCDay() + 7) % 7;
  let start = new Date(Date.UTC(chinaNow.getUTCFullYear(), chinaNow.getUTCMonth(), chinaNow.getUTCDate() + offset, startHour - 8));
  if (start.getTime() <= NOW.getTime() + 3600_000) start = new Date(start.getTime() + 7 * 86400_000);
  return { start: start.toISOString(), end: new Date(start.getTime() + (endHour - startHour) * 3600_000).toISOString() };
}
const saturday = nextWindow(6, 14, 16);
const sunday = nextWindow(0, 14, 16);
const wednesday = nextWindow(3, 16, 18);
const ids = {
  schedule: { saturday, sunday, wednesday },
  profiles: [] as string[],
  items: {} as Record<string, string>,
};

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const profiles = [
  ["acc-s1-a", "羽毛球·小林", "计算机", "羽毛球活动发起者"],
  ["acc-s1-b", "羽毛球·小周", "新闻", "周六有空，愿意休闲双打"],
  ["acc-s1-c", "羽毛球·小吴", "数学", "喜欢羽毛球，但只有周日有空"],
  ["acc-s1-d", "羽毛球·小郑", "物理", "喜欢羽毛球，但明确不参加本次活动"],
  ["acc-s1-e", "羽毛球·小冯", "化学", "周六可参加的第二位球友"],
  ["acc-s1-f", "羽毛球·小褚", "生物", "用于验证满员拒绝确认"],
  ["acc-s2-a", "摄影社·招募", "社会学", "摄影社普通成员招募者"],
  ["acc-s2-b", "摄影·新手", "经济学", "喜欢摄影和风光，没有经验和专业设备"],
  ["acc-s2-c", "摄影·不加入", "影视摄影", "专业相关，但明确不参加社团活动"],
  ["acc-s2-d", "音乐游戏·同学", "英语", "喜欢音乐与游戏，对摄影没有兴趣"],
  ["acc-s3-a", "宣传部·招募", "传播学", "摄影社宣传部设计岗位招募者"],
  ["acc-s3-b", "设计·愿意", "工业设计", "有平面设计经验，愿意承担宣传工作"],
  ["acc-s3-c", "摄影·无设计", "建筑学", "喜欢摄影，不具备平面设计能力"],
  ["acc-s3-d", "设计·不宣传", "视觉传达", "具备设计能力，但不愿承担宣传部工作"],
  ["acc-s4-a", "机器人·发起", "机械工程", "已有机械设计和电控成员，缺 ROS2 集成"],
  ["acc-s4-b", "ROS2·计科", "计算机", "有 ROS2 与 C++ 项目经验，愿意加入"],
  ["acc-s4-c", "机械·对照", "机械工程", "具备 SolidWorks 与机械结构设计，无 ROS2 经验"],
  ["acc-s4-d", "ROS2·跨专业", "材料科学", "跨专业但有 ROS2 与 C++ 实际项目经验"],
  ["acc-s5-a", "快递·需求", "法学", "需要周三下午代取一件快递"],
  ["acc-s5-b", "快递·可帮", "管理学", "周三同时间可到校园快递站代取"],
  ["acc-s5-c", "快递·也需求", "教育学", "同样需要别人代取，并非提供方"],
  ["acc-s5-d", "快递·时间不合", "历史学", "愿意代取，但只有其他时间有空"],
] as const;

type Case = {
  key: string;
  owner: string;
  scene: "pair" | "group";
  side: "supply" | "demand";
  kind: string;
  start: string;
  end: string;
  area: "east";
  placeName?: string;
  description: string;
  commitment?: "一次" | "每周一次" | "短期" | "长期";
  peopleMax?: number;
  matching: Omit<MatchingSpec, "version" | "scenarioId">;
};

const cases: Case[] = [
  {
    key: "s1-b", owner: "acc-s1-b", scene: "group", side: "demand", kind: "羽毛球",
    ...saturday,
    area: "east",
    placeName: "校内体育馆（虚构）", description: "愿意参加周六休闲双打", commitment: "一次",
    matching: { strategy: "shared_intent", willingness: "interested", topic: "周六休闲双打",
      interestIds: ["interest:badminton"], preferences: ["休闲双打"], level: 2 },
  },
  {
    key: "s1-c", owner: "acc-s1-c", scene: "group", side: "demand", kind: "羽毛球",
    ...sunday,
    area: "east",
    description: "只有周日有空，不应匹配周六活动", commitment: "一次",
    matching: { strategy: "shared_intent", willingness: "interested", topic: "周六休闲双打",
      interestIds: ["interest:badminton"], preferences: ["休闲双打"], level: 2 },
  },
  {
    key: "s1-d", owner: "acc-s1-d", scene: "group", side: "demand", kind: "羽毛球",
    ...saturday,
    area: "east",
    description: "喜欢羽毛球，但不参加本次活动", commitment: "一次",
    matching: { strategy: "shared_intent", willingness: "not_interested", topic: "周六休闲双打",
      interestIds: ["interest:badminton"], preferences: ["休闲双打"], level: 2 },
  },
  ...(["e", "f"] as const).map((letter) => ({
    key: `s1-${letter}`, owner: `acc-s1-${letter}`, scene: "group" as const, side: "demand" as const, kind: "羽毛球",
    ...saturday,
    area: "east" as const,
    description: "周六可参加的球友", commitment: "一次" as const,
    matching: { strategy: "shared_intent" as const, willingness: "interested" as const, topic: "周六休闲双打",
      interestIds: ["interest:badminton"], preferences: ["休闲双打"], level: 2 as const },
  })),
  {
    key: "s2-b", owner: "acc-s2-b", scene: "group", side: "demand", kind: "社团招新",
    ...saturday,
    area: "east",
    description: "没有摄影经验和专业设备，希望参加交流与采风", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "interest_fit", willingness: "interested",
      interestIds: ["interest:photography", "custom:interest:%E9%A3%8E%E5%85%89"], hoursPerWeek: 4 },
  },
  {
    key: "s2-c", owner: "acc-s2-c", scene: "group", side: "demand", kind: "社团招新",
    ...saturday,
    area: "east",
    description: "专业相关但不参加社团活动", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "interest_fit", willingness: "not_interested",
      interestIds: ["interest:photography"], hoursPerWeek: 4 },
  },
  {
    key: "s2-d", owner: "acc-s2-d", scene: "group", side: "demand", kind: "社团招新",
    ...saturday,
    area: "east",
    description: "只喜欢音乐与游戏", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "interest_fit", willingness: "interested",
      interestIds: ["interest:music", "custom:interest:%E6%B8%B8%E6%88%8F"], hoursPerWeek: 4 },
  },
  {
    key: "s3-b", owner: "acc-s3-b", scene: "group", side: "demand", kind: "社团部门招募",
    ...saturday,
    area: "east",
    description: "有平面设计经验，愿意负责宣传海报", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "role_fit", willingness: "interested",
      interestIds: ["interest:photography"], willingRoleIds: ["role:designer"],
      skills: [{ id: "skill:graphic-design", level: 3 }], hoursPerWeek: 5,
      evidence: [{ kind: "project", description: "虚构作品：校园活动宣传海报设计" }] },
  },
  {
    key: "s3-c", owner: "acc-s3-c", scene: "group", side: "demand", kind: "社团部门招募",
    ...saturday,
    area: "east",
    description: "很喜欢摄影，但没有平面设计能力", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "role_fit", willingness: "interested",
      interestIds: ["interest:photography"], willingRoleIds: ["role:designer"],
      skills: [{ id: "skill:photography", level: 3 }], hoursPerWeek: 5 },
  },
  {
    key: "s3-d", owner: "acc-s3-d", scene: "group", side: "demand", kind: "社团部门招募",
    ...saturday,
    area: "east",
    description: "有平面设计能力，但只愿担任摄影，不愿负责宣传部设计", commitment: "长期",
    matching: { strategy: "organization_role_fit", fitMode: "role_fit", willingness: "interested",
      interestIds: ["interest:photography"], willingRoleIds: ["role:photographer"],
      skills: [{ id: "skill:graphic-design", level: 3 }], hoursPerWeek: 5 },
  },
  {
    key: "s4-b", owner: "acc-s4-b", scene: "group", side: "demand", kind: "机器人竞赛",
    ...saturday,
    area: "east",
    description: "希望负责 ROS2 系统集成", commitment: "短期",
    matching: { strategy: "organization_role_fit", fitMode: "capability_complementarity", willingness: "interested",
      willingRoleIds: ["role:ros"], skills: [{ id: "skill:ros2", level: 3 }, { id: "skill:cpp", level: 3 }],
      hoursPerWeek: 8, evidence: [{ kind: "project", description: "虚构项目：ROS2 自主导航与 C++ 节点集成" }] },
  },
  {
    key: "s4-c", owner: "acc-s4-c", scene: "group", side: "demand", kind: "机器人竞赛",
    ...saturday,
    area: "east",
    description: "机械结构设计能力，不具备 ROS2 经验", commitment: "短期",
    matching: { strategy: "organization_role_fit", fitMode: "capability_complementarity", willingness: "interested",
      willingRoleIds: ["role:ros"], skills: [{ id: "skill:mechanical-design", level: 3 }], hoursPerWeek: 8 },
  },
  {
    key: "s4-d", owner: "acc-s4-d", scene: "group", side: "demand", kind: "机器人竞赛",
    ...saturday,
    area: "east",
    description: "跨专业，有实际 ROS2 与 C++ 项目经验，希望负责系统集成", commitment: "短期",
    matching: { strategy: "organization_role_fit", fitMode: "capability_complementarity", willingness: "interested",
      willingRoleIds: ["role:ros"], skills: [{ id: "skill:ros2", level: 3 }, { id: "skill:cpp", level: 3 }],
      hoursPerWeek: 8, evidence: [{ kind: "project", description: "虚构项目：跨专业 ROS2 导航与 C++ 集成" }] },
  },
  {
    key: "s5-b", owner: "acc-s5-b", scene: "pair", side: "supply", kind: "代取快递",
    ...wednesday,
    area: "east",
    placeName: "校园快递站（虚构）", description: "可到校园快递站帮忙代取一件",
    matching: { strategy: "supply_demand", willingness: "interested", resourceId: "快递", quantity: 1,
      durationMinutes: 120, timeRule: "cover" },
  },
  {
    key: "s5-c", owner: "acc-s5-c", scene: "pair", side: "demand", kind: "代取快递",
    ...wednesday,
    area: "east",
    placeName: "校园快递站（虚构）", description: "同样需要别人代取一件，不是提供方",
    matching: { strategy: "supply_demand", willingness: "interested", resourceId: "快递", quantity: 1,
      durationMinutes: 120, timeRule: "cover" },
  },
  {
    key: "s5-d", owner: "acc-s5-d", scene: "pair", side: "supply", kind: "代取快递",
    start: new Date(new Date(wednesday.start).getTime() + 3600_000).toISOString(), end: new Date(new Date(wednesday.start).getTime() + 3 * 3600_000).toISOString(),
    area: "east",
    placeName: "校园快递站（虚构）", description: "愿意代取，但 18 点后才有空",
    matching: { strategy: "supply_demand", willingness: "interested", resourceId: "快递", quantity: 1,
      durationMinutes: 120, timeRule: "cover" },
  },
];

store.replaceAll({ profiles: [], items: [], interests: [] });
for (const [id, name, major, intro] of profiles) {
  must(service.saveProfile({ id, name, major, intro, grade: "本科二年级", gender: "不透露",
    tags: [], contact: `demo-invalid-${id}`, createdAt: NOW.toISOString(), abilities: {} }, NOW));
  ids.profiles.push(id);
}
for (const entry of cases) {
  const item = must<Item>(service.createItem(entry.owner, {
    scene: entry.scene, side: entry.side, whenStart: new Date(entry.start).toISOString(),
    whenEnd: new Date(entry.end).toISOString(), area: entry.area,
    placeId: null, placeName: entry.placeName ?? "",
    choices: { kind: entry.kind, ...(entry.commitment ? { commitment: entry.commitment } : {}) },
    freeform: { description: entry.description }, payload: entry.peopleMax ? { peopleMax: entry.peopleMax } : {},
    randomOptIn: false, matching: { version: 2, ...entry.matching },
  } as unknown as Partial<ItemInput>, NOW));
  ids.items[entry.key] = item.id;
}
writeFileSync(join(dataDir, "acceptance-ids.json"), JSON.stringify(ids, null, 2));
console.log(JSON.stringify({ dataDir, profiles: ids.profiles.length, candidateItems: cases.length,
  scenarioHostsCreatedInBrowser: 5, contacts: "虚构且无效", originalRepositoryDataTouched: false }, null, 2));
