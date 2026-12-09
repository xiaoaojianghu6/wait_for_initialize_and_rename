/**
 * 演示用的种子数据：8 张信息卡、17 条条目、2 条对接记录。
 *
 * 时间都按「现在 + N 小时」生成，所以哪天跑都不会整批过期。
 * 人物和联系方式都是虚构的，只用来演示闭环。
 */

import type { Interest } from "../src/matching/interest";
import type { Item } from "../src/matching/item";
import type { Profile } from "../src/matching/profile";
import type { AreaKey } from "../src/matching/zones";

export type Seed = {
  profiles: Profile[];
  items: Item[];
  interests: Interest[];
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

function profile(
  id: string,
  name: string,
  grade: string,
  major: string,
  intro: string,
  tags: string[],
  contact: string,
  createdAt: string,
  about: Profile["about"] = {},
  images: { avatar: string; cover: string } | null = null,
): Profile {
  return {
    id,
    name,
    grade,
    gender: "不填",
    major,
    intro,
    about,
    tags,
    avatar: images?.avatar ?? null,
    cover: images?.cover ?? null,
    contact,
    createdAt,
  };
}

type ItemDraft = Omit<Item, "whenStart" | "whenEnd" | "placeId" | "state" | "createdAt"> & {
  from: number;
  to: number;
};

export function buildSeed(now: Date, options: SeedOptions = {}): Seed {
  const created = at(now, -48);
  const placeIdOf = options.placeIdOf ?? (() => null);

  // 每人写的项不一样：有人写实验室和硬件，有人只写爱好。头像和背景墙风格也各挑各的。
  const profiles: Profile[] = [
    profile(
      "p-xiaoman", "小满", "大三", "计算机",
      "周内在东九楼自习，周末不是在影院就是在球场。",
      ["电影", "自习", "羽毛球"], "微信 xiaoman_demo", created,
      {
        background: "武汉人，大一转专业到计算机，在数学系待过一年",
        lab: "在做校园二手书的小程序，导师放养，全靠自己和队友",
        software: "React、TypeScript、Figma，最近在啃 Rust",
        hobbies: "电影（偏爱动画和悬疑）、羽毛球、看展",
        lookingFor: "想找能一起看午夜场、或者互相监督自习的人",
      },
      { avatar: "/avatars/a1.jpg", cover: "/covers/c1.jpg" },
    ),
    profile(
      "p-momo", "默默", "大三", "建筑",
      "画图到凌晨的建筑狗，捡到东西会发失物招领。",
      ["电影", "音乐", "摄影"], "微信 momo_demo", created,
      {
        background: "江苏人，美术生考进来，熬夜熬出来的",
        lab: "在做老街区改造的毕设前期，模型做到一半",
        hardware: "富士 XT30、A3 打印机、切割垫和一堆模型材料",
        software: "Rhino、SU、CAD、PS，渲染用 D5",
        hobbies: "撸猫、胶片摄影、逛老街、听独立音乐",
        lookingFor: "想找能借我猫粮的，或者一起去拍老街的人",
      },
      { avatar: "/avatars/a2.jpg", cover: "/covers/c2.jpg" },
    ),
    profile(
      "p-ahuo", "阿火", "大二", "机械",
      "不是在球场，就是在去球场的路上。",
      ["羽毛球", "篮球", "跑步"], "微信 ahuo_demo", created,
      {
        background: "湖北人，体育特长生没走成，靠文化课进来的",
        hardware: "两把羽毛球拍、一个斯伯丁篮球、护膝若干",
        hobbies: "羽毛球、篮球、跑步，偶尔打两把游戏",
        lookingFor: "找固定搭子，每周三晚上体育馆，别鸽",
      },
      { avatar: "/avatars/a3.jpg", cover: "/covers/c3.jpg" },
    ),
    profile(
      "p-zhou", "老周", "大四", "电气",
      "毕业季，场地和球拍都能借，人也快走了。",
      ["羽毛球", "乒乓球"], "微信 laozhou_demo", created,
      {
        background: "湖南人，大四，保研本校，毕设做电力电子",
        lab: "实验室在东五楼，最近在写论文，天天被审稿意见追",
        hardware: "球拍、充电宝、电动车（可以载人）、电烙铁和示波器",
        software: "MATLAB、Simulink、Python，论文用 LaTeX 排版",
        hobbies: "羽毛球、乒乓球、骑行、煮火锅",
        lookingFor: "毕业前想多打几场球，也想认识不同专业的人",
      },
      { avatar: "/avatars/a4.jpg", cover: "/covers/c4.jpg" },
    ),
    profile(
      "p-lin", "林溪", "研究生", "电子",
      "实验室在东五楼，喜欢安静自习，也想找人一起做项目。",
      ["自习", "科研", "竞赛"], "微信 linxi_demo", created,
      {
        background: "河南人，本科在武汉，研究生方向是柔性电子",
        lab: "在做可穿戴传感器，导师很 push，周末也在实验室",
        hardware: "3D 打印机、示波器、几块开发板",
        software: "Python、MATLAB、Altium、KLayout",
        hobbies: "自习、跑步、偶尔拼乐高",
        lookingFor: "想找能一起泡图书馆的，或者一起参加比赛做硬件的",
      },
      { avatar: "/avatars/a5.jpg", cover: "/covers/c5.jpg" },
    ),
    profile(
      "p-kai", "阿凯", "大二", "软件",
      "竞赛组队常客，找人一起做项目。",
      ["竞赛", "科研", "桌游"], "微信 akai_demo", created,
      {
        background: "广东人，大一就在接外包，攒了点经验",
        lab: "在做校园二手交易平台，周末黑客松常客",
        hardware: "一台游戏本、外接显示器、机械键盘",
        software: "Vue、Node、MySQL，部署用 Docker",
        hobbies: "写代码、打游戏、遛家里的柯基",
        lookingFor: "找会前端和设计的队友，能熬夜更好",
      },
      { avatar: "/avatars/a6.jpg", cover: "/covers/c6.jpg" },
    ),
    profile(
      "p-tang", "糖糖", "大一", "外国语",
      "桌游社负责人，喜欢约饭和桌游。",
      ["约饭", "桌游", "社团"], "QQ tangtang_demo", created,
      {
        background: "四川人，刚大一，想认识更多人",
        hobbies: "桌游、约饭、追番、拼图",
        software: "会一点 PS 和剪映",
        lookingFor: "想找能一起吃饭、一起玩桌游的新朋友，零基础也行",
      },
      { avatar: "/avatars/a7.jpg", cover: "/covers/c7.jpg" },
    ),
    profile(
      "p-yan", "小妍", "研究生", "医科",
      "夜跑和志愿活动常客。",
      ["跑步", "志愿活动"], "微信 xiaoyan_demo", created,
      {
        background: "山东人，医学院五年制，现在在附属医院轮转",
        lab: "做的是肿瘤免疫方向，实验和夜班交替",
        hobbies: "夜跑、志愿活动、看海、听播客",
        lookingFor: "想找一起夜跑的，或者周末去做志愿的",
      },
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
      placeName: "光谷体育馆", from: 5, to: 10,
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

  const items: Item[] = drafts.map(({ from, to, ...rest }) => ({
    ...rest,
    whenStart: at(now, from),
    whenEnd: at(now, to),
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

  return { profiles, items, interests };
}
