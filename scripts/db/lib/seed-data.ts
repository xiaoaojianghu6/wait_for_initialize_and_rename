/**
 * 种子数据：演示玩家、小队、示例故事、NPC 信件。
 *
 * 地点一律用「名称」引用，由 seed.ts 在运行时对照 places.json 解析成 id；
 * 找不到名称的条目直接跳过，不报错。这样地点表重新生成、id 变了也不用改这里。
 */

/** 种子里固定的写入时间，保证重复灌种子得到同样的顺序 */
export const SEED_TIME = "2026-01-01T08:00:00.000Z";

export type SeedSquad = { id: string; name: string; motto: string };

export const SEED_SQUADS: readonly SeedSquad[] = [
  { id: "bingyan", name: "冰岩小队", motto: "把校园走成一张网" },
  { id: "orienteering", name: "定向越野小队", motto: "迷路也是一种路线" },
];

export type SeedPlayer = {
  id: string;
  name: string;
  /** 是否出现在演示身份切换列表里 */
  demo: boolean;
  squadId: string | null;
};

/** 演示玩家 me 是默认身份；其余原型作者只作为示例故事的署名 */
export const SEED_PLAYERS: readonly SeedPlayer[] = [
  { id: "me", name: "小喻", demo: true, squadId: "bingyan" },
  { id: "u-rain", name: "小雨", demo: true, squadId: "bingyan" },
  { id: "u-aze", name: "阿泽", demo: true, squadId: "orienteering" },
  { id: "u-lin", name: "林同学", demo: true, squadId: "orienteering" },
  { id: "u-momo", name: "默默", demo: false, squadId: null },
  { id: "u-orange", name: "橙子", demo: false, squadId: null },
  { id: "u-zhi", name: "知知", demo: false, squadId: null },
  { id: "u-xing", name: "星野", demo: false, squadId: null },
  { id: "u-pao", name: "跑跑", demo: false, squadId: null },
  { id: "u-qiu", name: "小球", demo: false, squadId: null },
  { id: "u-tong", name: "梧桐", demo: false, squadId: null },
  { id: "u-blue", name: "蓝蓝", demo: false, squadId: null },
  { id: "u-shan", name: "山风", demo: false, squadId: null },
];

/** 没有原型故事的高优先级地点，由这些作者轮流署名补一条通用故事 */
export const AUTO_STORY_AUTHORS: readonly string[] = [
  "u-momo",
  "u-orange",
  "u-zhi",
  "u-xing",
  "u-pao",
  "u-qiu",
  "u-tong",
  "u-blue",
  "u-shan",
];

export type SeedStory = {
  id: string;
  placeName: string;
  authorId: string;
  title: string;
  body: string;
  likes: number;
};

/** 原型 STORY_SEEDS，点赞数作为 base_likes 写入 */
export const SEED_STORIES: readonly SeedStory[] = [
  {
    id: "library-owner",
    placeName: "主校区图书馆",
    authorId: "u-rain",
    title: "我读书太猛了",
    body: "在三楼找到了靠窗的位置。今天读完了最后一章，也看见了树影慢慢爬过书页。",
    likes: 128,
  },
  {
    id: "library-mine",
    placeName: "主校区图书馆",
    authorId: "me",
    title: "开学后的第一本书",
    body: "给自己留一个安静的下午。从第一本书开始，把喜欢的日子一页页收好。",
    likes: 128,
  },
  {
    id: "library-challenger",
    placeName: "主校区图书馆",
    authorId: "u-aze",
    title: "今天也在偷偷升级",
    body: "终于搞懂了困扰我一周的题。走出图书馆时，感觉天都比昨天亮了一点。",
    likes: 124,
  },
  {
    id: "museum-first",
    placeName: "校史馆",
    authorId: "u-lin",
    title: "在老照片里遇见华科",
    body: "校史馆里的一张张照片，把熟悉的道路变成了一段段新的故事。",
    likes: 67,
  },
  {
    id: "park-first",
    placeName: "青年园",
    authorId: "u-momo",
    title: "青年园的风有自己的节奏",
    body: "带上一本书，坐在长椅上，和树叶一起享受了半小时的发呆。",
    likes: 86,
  },
  {
    id: "park-second",
    placeName: "青年园",
    authorId: "u-orange",
    title: "捡到一片秋天",
    body: "今天的任务是找到最漂亮的叶子。完成！",
    likes: 52,
  },
  {
    id: "west12-first",
    placeName: "西十二楼",
    authorId: "u-zhi",
    title: "早八路上的一束光",
    body: "赶在铃声前走进教室，发现朝阳刚好落在空着的座位上。",
    likes: 42,
  },
  {
    id: "east9-first",
    placeName: "东九楼",
    authorId: "u-xing",
    title: "连廊尽头的小惊喜",
    body: "下课后多走了一层楼，收获了今天最好看的天空。",
    likes: 74,
  },
  {
    id: "field-first",
    placeName: "中心操场",
    authorId: "u-pao",
    title: "三公里以后，烦恼下线",
    body: "晚风很舒服，跑道上的每一个人都在用自己的速度向前。",
    likes: 95,
  },
  {
    id: "gym-first",
    placeName: "光谷体育馆",
    authorId: "u-qiu",
    title: "这次终于接住了",
    body: "和朋友打了一下午羽毛球。输赢不重要，一起笑到肚子疼才是正事。",
    likes: 61,
  },
  {
    id: "wutong-first",
    placeName: "梧桐语",
    authorId: "u-tong",
    title: "咖啡旁边写下一个新点子",
    body: "本来只是想歇一会儿，结果和朋友聊出了一个好玩的校园计划。",
    likes: 58,
  },
  {
    id: "lake-first",
    placeName: "喻家湖",
    authorId: "u-blue",
    title: "把日落装进口袋",
    body: "今天的喻家湖有一整片橘子汽水色的天空，适合慢慢走，也适合不说话。",
    likes: 109,
  },
  {
    id: "mountain-first",
    placeName: "喻家山",
    authorId: "u-shan",
    title: "走进森林的周末",
    body: "沿着小路爬上喻家山，才发现离宿舍这么近的地方，藏着这么多绿色。",
    likes: 88,
  },
];

/** 每个地点最多几条示例故事 */
export const MAX_SEED_STORIES_PER_PLACE = 2;

export type SeedLetter = {
  id: string;
  placeName: string;
  fromName: string;
  title: string;
  body: string;
};

/** v1 留下的 NPC 信件，等玩家到地点去取 */
export const SEED_LETTERS: readonly SeedLetter[] = [
  {
    id: "npc-library",
    placeName: "主校区图书馆",
    fromName: "上一届邮差 · 阿岚",
    title: "给刚借完书的人",
    body: "如果你翻开这本书时，里面还夹着一张旧借书卡，那大概是我留下的。请替我把这张明信片寄给下一个坐在这张桌子前的人。",
  },
  {
    id: "npc-museum",
    placeName: "校史馆",
    fromName: "校史馆的值班员",
    title: "写给七十年后的华科",
    body: "今天来了一群拍毕业照的人。我把他们的笑声也收进了这封信里，等你来取。",
  },
  {
    id: "npc-microwave",
    placeName: "山顶邮局",
    fromName: "山顶的风",
    title: "海拔最高的一封信",
    body: "爬上来辛苦了。这里的风会把字吹歪，但不会把话吹散。回信请写给你最想见的人。",
  },
  {
    id: "npc-yunyuan",
    placeName: "韵苑驿站",
    fromName: "韵苑 27 栋的学姐",
    title: "致还没睡的人",
    body: "十一点半的走廊很安静，只有洗衣机和这封信在响。明天早八，记得吃早饭。",
  },
  {
    id: "npc-baijing",
    placeName: "百景园餐厅",
    fromName: "百景园的常客",
    title: "一份多打的菜",
    body: "阿姨今天多给了我一勺。我把这份好运寄给你，记得也分给别人。",
  },
  {
    id: "npc-east9",
    placeName: "东九教学楼",
    fromName: "东九晚自习的人",
    title: "靠窗第三排",
    body: "如果你也坐过这个位置，应该见过操场熄灯的样子。那是我最喜欢的十分钟。",
  },
];
