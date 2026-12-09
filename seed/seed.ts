/**
 * 演示用的种子数据：8 张信息卡、21 条条目、2 条对接记录、1 条认识关系。
 *
 * 时间都按「现在 + N 小时」生成，所以哪天跑都不会整批过期；
 * 有的条目是「时间都行」，用来演示不卡时间的那条路。
 * 人物和联系方式都是虚构的，只用来演示闭环。
 */

import type { Interest } from "../src/matching/interest";
import { whenAny, whenSlots, type Item, type TimeSlot } from "../src/matching/item";
import type { Profile } from "../src/matching/profile";
import type { Relation } from "../src/matching/relation";
import type { AreaKey } from "../src/matching/zones";

export type Seed = {
  profiles: Profile[];
  items: Item[];
  interests: Interest[];
  relations: Relation[];
};

export type SeedOptions = {
  /** 按地点名查 campus/places.json 里的 id；查不到就留空（只影响对接成功后的步行时间展示） */
  placeIdOf?: (name: string) => number | null;
};

const HOUR = 3600_000;
const HALF_HOUR = 1800_000;

/** now 之后 hours 小时，取整到下一个半点 */
function at(now: Date, hours: number): string {
  const ms = now.getTime() + hours * HOUR;
  return new Date(Math.ceil(ms / HALF_HOUR) * HALF_HOUR).toISOString();
}

/** 草稿里的时间：from/to 都空就是「时间都行」 */
function whenOf(
  now: Date,
  from: number | null,
  to: number | null,
  also?: Array<{ from: number; to: number }>,
) {
  if (from == null || to == null) return whenAny();
  const slots: TimeSlot[] = [{ start: at(now, from), end: at(now, to) }];
  for (const extra of also ?? []) slots.push({ start: at(now, extra.from), end: at(now, extra.to) });
  return whenSlots(slots);
}

function profile(
  id: string,
  name: string,
  grade: string,
  major: string,
  story: string,
  tags: string[],
  contact: string,
  createdAt: string,
  images: { avatar: string; cover: string } | null = null,
): Profile {
  return {
    id,
    name,
    grade,
    gender: "不填",
    major,
    story,
    tags,
    avatar: images?.avatar ?? null,
    cover: images?.cover ?? null,
    contact,
    createdAt,
  };
}

/** from/to 都是 null 表示「时间都行」；也支持再挂几块时间段 */
type ItemDraft = Omit<Item, "when" | "placeId" | "state" | "createdAt"> & {
  from: number | null;
  to: number | null;
  also?: Array<{ from: number; to: number }>;
};

export function buildSeed(now: Date, options: SeedOptions = {}): Seed {
  const created = at(now, -48);
  const placeIdOf = options.placeIdOf ?? (() => null);

  // 每个人的自我介绍都是自己写的：写几段、写什么不一样。头像和背景墙风格也各挑各的。
  const profiles: Profile[] = [
    profile(
      "p-xiaoman", "小满", "大三", "计算机",
      "武汉人，大一从数学系转到计算机，多读了一年也认了。\n\n现在在做校园二手书的小程序，导师基本放养，进度全靠自己和队友催。平时写 React 和 TypeScript，画图用 Figma，最近在啃 Rust，属于能看懂但写不利索。\n\n周末不是在影院就是在球场，偏爱动画和悬疑片，羽毛球打得一般但很上头。想找能一起看午夜场的人，或者互相监督自习的也行。",
      ["电影", "自习", "羽毛球"], "微信 xiaoman_demo", created,
      { avatar: "/avatars/a1.jpg", cover: "/covers/c1.jpg" },
    ),
    profile(
      "p-momo", "默默", "大三", "建筑",
      "江苏人，美术生考进来的，熬夜是常态。\n\n毕设前期在做老街区改造，模型做到一半，Rhino 和 SU 换着用，渲染丢给 D5。手里有台富士 XT30、一台 A3 打印机，还有一堆切割垫和模型材料，缺什么可以来问。\n\n平时撸猫、拍胶片、逛老街、听独立音乐，凌晨画完图会去便利店买关东煮。想找能一起去拍老街的人。",
      ["电影", "音乐", "摄影"], "微信 momo_demo", created,
      { avatar: "/avatars/a2.jpg", cover: "/covers/c2.jpg" },
    ),
    profile(
      "p-ahuo", "阿火", "大二", "机械",
      "湖北人，本来走体育特长生，最后没走成，靠文化课考进来的。\n\n生活基本两点一线，不是在球场就是在去球场的路上。手里有两把羽毛球拍、一个斯伯丁篮球，护膝常年备着。\n\n羽毛球想找固定搭子，每周三晚上体育馆，说好了别放我鸽子。",
      ["羽毛球", "篮球", "跑步"], "微信 ahuo_demo", created,
      { avatar: "/avatars/a3.jpg", cover: "/covers/c3.jpg" },
    ),
    profile(
      "p-zhou", "老周", "大四", "电气",
      "湖南人，大四，保研本校，毕设做电力电子。\n\n实验室在东五楼，最近天天写论文，被审稿意见追着改。手边有球拍、充电宝、电动车（能载人）、电烙铁和示波器，常用的工具是 MATLAB、Simulink 和 Python，论文用 LaTeX 排。\n\n毕业前想多打几场球，也想认识些不同专业的人。煮火锅我比较在行。",
      ["羽毛球", "乒乓球"], "微信 laozhou_demo", created,
      { avatar: "/avatars/a4.jpg", cover: "/covers/c4.jpg" },
    ),
    profile(
      "p-lin", "林溪", "研究生", "电子",
      "河南人，本科也在武汉，研究生做柔性电子。\n\n平时在实验室做可穿戴传感器，导师比较 push，周末基本也在。手边有 3D 打印机、示波器和几块开发板，软件用 Python、MATLAB、Altium 和 KLayout。\n\n喜欢安静，能连着在图书馆坐一天。想找一起泡图书馆的，或者一起做硬件比赛的人。偶尔拼乐高。",
      ["自习", "科研", "竞赛"], "微信 linxi_demo", created,
      { avatar: "/avatars/a5.jpg", cover: "/covers/c5.jpg" },
    ),
    profile(
      "p-kai", "阿凯", "大二", "软件",
      "广东人，大一就开始接外包，所以比同届多了点项目经验。\n\n现在在做校园二手交易平台，周末常去黑客松。一台游戏本、外接显示器、机械键盘，代码写完就打两把游戏。\n\n家里有只柯基，周末会带它出去遛。找队友的话，会前端和设计的优先，能熬夜更好。",
      ["竞赛", "科研", "桌游"], "微信 akai_demo", created,
      { avatar: "/avatars/a6.jpg", cover: "/covers/c6.jpg" },
    ),
    profile(
      "p-tang", "糖糖", "大一", "外国语",
      "四川人，刚上大一，想认识更多人。\n\n桌游社的负责人，手里有一堆桌游和拼图，缺牌搭子随时喊我。会一点 PS 和剪映，剪社团招新视频够用。\n\n喜欢约饭、追番，也爱张罗局。零基础也能一起玩，不用怕不会规则。",
      ["约饭", "桌游", "社团"], "QQ tangtang_demo", created,
      { avatar: "/avatars/a7.jpg", cover: "/covers/c7.jpg" },
    ),
    profile(
      "p-yan", "小妍", "研究生", "医科",
      "山东人，医学院五年制，现在在附属医院轮转。\n\n做的是肿瘤免疫方向，实验和夜班交替，作息有点乱。忙起来一天只吃两顿，闲下来会去海边走走。\n\n夜跑是固定习惯，也常去做志愿。想找一起夜跑的，或者周末一起去做志愿的人。",
      ["跑步", "志愿活动"], "微信 xiaoyan_demo", created,
      { avatar: "/avatars/a8.jpg", cover: "/covers/c8.jpg" },
    ),
  ];

  const drafts: ItemDraft[] = [
    // ---- 人找人 ----
    {
      id: "it-umbrella-found", owner: "p-momo", scene: "pair", side: "supply", area: "east",
      placeName: "东校区图书馆", from: 2, to: 8,
      choices: { kind: "失物招领" },
      freeform: {
        description: "今天下午在东校区图书馆门口捡到一把黑色长柄雨伞，伞柄上贴了贴纸。",
        requirements: "失主请说清伞柄上贴的是什么图案",
      },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-umbrella-lost", owner: "p-xiaoman", scene: "pair", side: "demand", area: "east",
      placeName: "东九教学楼", from: 1, to: 10,
      choices: { kind: "失物招领" },
      freeform: {
        description: "在东九楼丢了一把黑色长柄雨伞，伞柄上贴了猫猫贴纸。",
        requirements: "捡到的同学麻烦联系一下",
      },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-express-pick", owner: "p-kai", scene: "pair", side: "supply", area: "west",
      placeName: "紫菘学生公寓", from: 3, to: 7,
      choices: { kind: "代取快递" },
      freeform: { description: "今晚要去紫菘取快递，可以顺便帮带一件小件。", requirements: "只带小件，重的带不动" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-express-want", owner: "p-lin", scene: "pair", side: "demand", area: "central",
      placeName: "主校区图书馆", from: 4, to: 9,
      choices: { kind: "代取快递" },
      freeform: { description: "在主图写论文，有个紫菘的快递想找人帮忙取一下。", requirements: "今晚之前拿到就行" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-racket-lend", owner: "p-zhou", scene: "pair", side: "supply", area: "south",
      placeName: "光谷体育馆", from: null, to: null,
      choices: { kind: "借东西" },
      freeform: { description: "体育馆有备用球拍，可以借给来打球的人。", requirements: "用完当晚还" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-racket-want", owner: "p-ahuo", scene: "pair", side: "demand", area: "south",
      placeName: "光谷体育馆", from: 6, to: 9,
      choices: { kind: "借东西" },
      freeform: { description: "晚上去体育馆打羽毛球，没带球拍，想借一把。", requirements: "自带球" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-milk-tea-expired", owner: "p-tang", scene: "pair", side: "supply", area: "central",
      placeName: "东五楼", from: -6, to: -2,
      choices: { kind: "拼单" },
      freeform: { description: "中午拼奶茶，已经拼满了。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    // ---- 拉人组队 ----
    {
      id: "it-movie-host", owner: "p-xiaoman", scene: "group", side: "supply", area: "east",
      placeName: "韵苑学生食堂", from: 20, to: 24,
      choices: { kind: "看电影", commitment: "一次" },
      freeform: {
        description: "明晚想看《寻梦环游记》国语版，光谷万达 19:40 那场，想找几个人一起去。",
        requirements: "别鸽，准时到",
      },
      payload: { peopleMax: 4 }, randomOptIn: true,
    },
    {
      id: "it-movie-join", owner: "p-momo", scene: "group", side: "demand", area: "east",
      placeName: "韵苑学生食堂", from: 21, to: 24,
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想找人一起看《寻梦环游记》，一个人看没意思。", requirements: "" },
      payload: {}, randomOptIn: true,
    },
    {
      id: "it-movie-join-kai", owner: "p-kai", scene: "group", side: "demand", area: "central",
      placeName: "东五楼", from: 20, to: 23,
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想看《寻梦环游记》，求带。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-badminton-host", owner: "p-ahuo", scene: "group", side: "supply", area: "south",
      placeName: "光谷体育馆", from: 5, to: 8,
      choices: { kind: "运动", commitment: "每周一次" },
      freeform: { description: "每周三晚上在体育馆打羽毛球，双打缺两个人。", requirements: "会打一点就行" },
      payload: { peopleMax: 2 }, randomOptIn: false,
    },
    {
      id: "it-badminton-join", owner: "p-zhou", scene: "group", side: "demand", area: "south",
      placeName: "光谷体育馆", from: 6, to: 8,
      choices: { kind: "运动", commitment: "每周一次" },
      freeform: { description: "想找固定的羽毛球搭子，每周三晚上都行。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-badminton-join-yan", owner: "p-yan", scene: "group", side: "demand", area: "south",
      placeName: "光谷体育馆", from: 6, to: 8,
      choices: { kind: "运动", commitment: "每周一次" },
      freeform: { description: "想找羽毛球搭子，每周三晚上可以。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-badminton-join-tang", owner: "p-tang", scene: "group", side: "demand", area: "central",
      placeName: "东五楼", from: 6, to: 8,
      choices: { kind: "运动", commitment: "每周一次" },
      freeform: { description: "刚开始学羽毛球，想找人带带。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-club-recruit", owner: "p-tang", scene: "group", side: "supply", area: "central",
      placeName: "东五楼", from: 30, to: 54,
      choices: { kind: "社团招新", commitment: "短期" },
      freeform: { description: "桌游社周末招新，来玩一局就能入会。", requirements: "零基础也欢迎" },
      payload: { peopleMax: 10 }, randomOptIn: false,
    },
    {
      id: "it-contest-host", owner: "p-kai", scene: "group", side: "supply", area: "central",
      placeName: "东五楼", from: 30, to: 54,
      choices: { kind: "竞赛组队", commitment: "长期" },
      freeform: { description: "黑客松找队友，想找会前端和设计的同学。", requirements: "能熬夜，有作品更好" },
      payload: { peopleMax: 3 }, randomOptIn: true,
    },
    {
      id: "it-contest-join", owner: "p-lin", scene: "group", side: "demand", area: "central",
      placeName: "东五楼", from: 30, to: 54,
      choices: { kind: "竞赛组队", commitment: "长期" },
      freeform: { description: "想参加黑客松，会一点前端，找队伍。", requirements: "" },
      payload: {}, randomOptIn: true,
    },
    // ---- 场地转让 ----
    {
      id: "it-court-release", owner: "p-zhou", scene: "venue", side: "supply", area: "south",
      placeName: "光谷体育馆", from: 5, to: 7,
      choices: { kind: "羽毛球", capacity: "1-2人" },
      freeform: { description: "今晚体育馆 3 号场我订了但去不了，转给需要的人。", requirements: "自带球和球拍" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-court-want", owner: "p-ahuo", scene: "venue", side: "demand", area: "south",
      placeName: "光谷体育馆", from: 5, to: 7,
      choices: { kind: "羽毛球", capacity: "1-2人" },
      freeform: { description: "今晚想打羽毛球，有没有人转场地。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-classroom-release", owner: "p-lin", scene: "venue", side: "supply", area: "central",
      placeName: "东五楼", from: 28, to: 32,
      choices: { kind: "教室", capacity: "10人以上" },
      freeform: { description: "明天下午东五楼 201 小组讨论室空着，可以借用。", requirements: "用完把椅子摆回去" },
      payload: {}, randomOptIn: false,
    },
    {
      id: "it-court-want-yan", owner: "p-yan", scene: "venue", side: "demand", area: "east",
      placeName: "东操场", from: 26, to: 30,
      choices: { kind: "篮球", capacity: "3-5人" },
      freeform: { description: "明天下午想打篮球，缺场地。", requirements: "" },
      payload: {}, randomOptIn: false,
    },
  ];

  const items: Item[] = drafts.map(({ from, to, also, ...rest }) => ({
    ...rest,
    when: whenOf(now, from, to, also),
    placeId: placeIdOf(rest.placeName),
    state: "open",
    createdAt: created,
  }));

  const interests: Interest[] = [
    {
      id: "in-movie-kai",
      fromItemId: "it-movie-join-kai",
      toItemId: "it-movie-host",
      fromProfileId: "p-kai",
      toProfileId: "p-xiaoman",
      state: "pending",
      via: "manual",
      createdAt: at(now, -3),
      decidedAt: null,
    },
    {
      id: "in-badminton-zhou",
      fromItemId: "it-badminton-join",
      toItemId: "it-badminton-host",
      fromProfileId: "p-zhou",
      toProfileId: "p-ahuo",
      state: "accepted",
      via: "manual",
      createdAt: at(now, -20),
      decidedAt: at(now, -18),
    },
  ];

  // 老周和阿火已经撮合成功：需求侧条目标为已撮合，供应侧还剩 1 个名额
  for (const item of items) {
    if (item.id === "it-badminton-join") item.state = "matched";
  }

  // 演示「已认识」：小满已经见过默默，不再推荐给他
  const relations: Relation[] = [
    {
      id: "p-xiaoman:p-momo",
      viewerId: "p-xiaoman",
      targetId: "p-momo",
      state: "known",
      createdAt: at(now, -20),
    },
  ];

  return { profiles, items, interests, relations };
}
