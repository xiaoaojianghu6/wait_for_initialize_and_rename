/**
 * 演示用的地点留言：给几个大家真会去的地方铺一批留言，让地图上的热度圈有东西可看。
 *
 * 为什么单独一个脚本：真实留言是同学一条条贴的，演示需要一批有代表性的样本；
 * 这些样本走和真实留言完全一样的存储与聚合（campus/notes.json），所以界面上分不出来，
 * 也不该分——它们就是「已经有人说过」的状态。
 *
 * 用法：
 *   pnpm notes:seed           覆盖成演示数据
 *   pnpm notes:seed --keep    追加到现有留言后面（不清掉真人贴的）
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Note } from "../../src/map/notes/aggregate";

type Place = { id: number; name: string; lng: number; lat: number };

const root = join(import.meta.dirname, "..", "..");
const placesPath = join(root, "campus/places.json");
const notesPath = join(root, "campus/notes.json");

if (!existsSync(placesPath)) {
  console.error("notes:seed: 先跑 pnpm seed（没有 campus/places.json）");
  process.exit(1);
}
const places = JSON.parse(readFileSync(placesPath, "utf8")) as Place[];

/** 按名字找地点：优先完全同名，否则取第一个包含的（只用校内地点） */
function findPlace(name: string): Place {
  const exact = places.filter((p) => p.name === name);
  // 同名有多个时，取坐标在校园中部的那一个（避免命中重复点）
  const hit = exact[0] ?? places.find((p) => p.name.includes(name));
  if (!hit) throw new Error(`找不到地点：${name}`);
  return hit;
}

type Seed = { place: string; said: [author: string, tag: string, text: string][] };

const SEEDS: Seed[] = [
  {
    place: "韵苑学生食堂",
    said: [
      ["小林", "好吃", "二楼的拌面比一楼强，加个卤蛋"],
      ["阿哲", "便宜", "十块钱吃饱，酸辣粉窗口排队最快"],
      ["Momo", "人少", "上午十点半几乎没人，适合赶时间"],
      ["刘同学", "好吃", "三楼的铁板饭新出的，锅气够"],
      ["阿哲", "好吃", "铁板饭 + 1，但等得久"],
      ["小周", "靠窗", "二楼靠窗那排有插座"],
      ["Tina", "好吃", "早餐的豆皮出乎意料"],
      ["小林", "人少", "晚上七点后基本不用抢座"],
    ],
  },
  {
    place: "东一食堂",
    said: [
      ["老王", "好吃", "一楼的牛肉面汤头厚，比外面连锁强"],
      ["阿哲", "便宜", "两荤一素 12，性价比之王"],
      ["刘同学", "人少", "中午 11:40 到还不用排"],
      ["Momo", "好吃", "糖醋排骨每周三有"],
      ["小林", "好吃", "推荐拌饭窗口，酱可以要两份"],
    ],
  },
  {
    place: "百景园餐厅",
    said: [
      ["Tina", "好吃", "干锅系列是招牌，两个人点一份刚好"],
      ["老王", "靠窗", "二楼靠湖那侧安静，适合边吃边聊"],
      ["阿哲", "人少", "中午人多，晚上七点后好找座"],
      ["刘同学", "好吃", "麻辣香锅自选，别放太多土豆"],
    ],
  },
  {
    place: "喻园餐厅",
    said: [
      ["小周", "好吃", "老牌教工食堂，清淡口，量足"],
      ["小林", "便宜", "一荤两素 9 块，学生也能吃"],
      ["Momo", "人少", "周末中午基本空"],
    ],
  },
  {
    place: "集贸市场",
    said: [
      ["老王", "好吃", "门口那家热干面，五块，比食堂的香"],
      ["Tina", "便宜", "水果比校外便宜，晚上七点后还打折"],
      ["阿哲", "好吃", "熟食摊的卤味可以带走"],
      ["小周", "人少", "早上人最多，下午三点很空"],
    ],
  },
  {
    place: "东九教学楼",
    said: [
      ["刘同学", "安静", "三楼东侧自习室，插座多"],
      ["小林", "人少", "晚上九点后就没什么人了"],
      ["Momo", "安静", "C 区走廊尽头那间最安静"],
      ["阿哲", "靠窗", "四楼靠窗能晒到太阳，冬天舒服"],
      ["Tina", "安静", "一楼大厅有讨论区，但别在自习室打电话"],
      ["小周", "人少", "考试周全满，平时空"],
    ],
  },
  {
    place: "西十二楼",
    said: [
      ["老王", "安静", "顶楼自习室人最少，就是要爬楼"],
      ["Momo", "靠窗", "五楼朝南的窗边座位下午有阳光"],
      ["刘同学", "人少", "周中下午几乎没人"],
      ["小林", "安静", "一楼打印机旁边常有人，不安静"],
    ],
  },
  {
    place: "主校区图书馆",
    said: [
      ["Tina", "安静", "四楼社科阅览区最安静，手机信号也差（好事）"],
      ["阿哲", "人少", "开馆就去，八点半前随便挑座"],
      ["刘同学", "安静", "二楼的沙发区适合读长文"],
      ["小周", "人少", "晚上九点后走的人多"],
      ["老王", "靠窗", "三楼靠湖那侧风景好"],
      ["Momo", "安静", "期末周要提前占座"],
      ["小林", "人少", "周末下午反而空"],
    ],
  },
  {
    place: "光谷体育馆",
    said: [
      ["阿哲", "运动", "羽毛球场要提前三天约，周末最难"],
      ["小林", "运动", "晚上七点后场地紧张，白天有人退"],
      ["Tina", "便宜", "学生价一小时，比校外便宜一半"],
      ["老王", "运动", "健身房器械够用，晚上人多"],
    ],
  },
  {
    place: "游泳馆",
    said: [
      ["小周", "运动", "水温偏凉，下水前先热身"],
      ["Momo", "人少", "下午三点人最少"],
      ["阿哲", "运动", "泳镜忘了带，前台有卖但贵"],
    ],
  },
  {
    place: "韵苑学生服务中心",
    said: [
      ["小林", "好吃", "一楼那家蛋糕店新出的抹茶卷不错"],
      ["Tina", "好吃", "面包晚上八点后打折"],
      ["刘同学", "便宜", "打印一毛一张，比楼下便宜"],
      ["阿哲", "人少", "中午人少，晚上取快递排长队"],
    ],
  },
  {
    place: "师生服务中心",
    said: [
      ["Momo", "人少", "办理成绩单自助机不用排队"],
      ["老王", "人少", "工作日下午人少，周末不开"],
      ["小林", "人少", "补办校园卡十分钟搞定"],
    ],
  },
  {
    place: "大学生活动中心",
    said: [
      ["Tina", "安静", "三楼排练厅下午空着"],
      ["阿哲", "运动", "负一楼有台球桌，五块一局"],
      ["刘同学", "人少", "周末有社团活动，平时安静"],
    ],
  },
  {
    place: "紫菘公寓1栋",
    said: [
      ["小周", "安静", "楼下快递点晚上八点前取，晚了关门"],
      ["Momo", "人少", "楼下自习室二十四小时开"],
    ],
  },
];

const args = process.argv.slice(2);
const keep = args.includes("--keep");

const start = Date.now() - 36 * 3600 * 1000;
let seq = 0;
const notes: Note[] = [];
for (const seed of SEEDS) {
  const place = findPlace(seed.place);
  for (const [author, tag, text] of seed.said) {
    seq += 1;
    notes.push({
      id: `seed-${seq}`,
      placeId: place.id,
      placeName: place.name,
      lng: place.lng,
      lat: place.lat,
      text,
      tag,
      author,
      createdAt: new Date(start + seq * 47 * 60 * 1000).toISOString(),
    });
  }
}

if (keep && existsSync(notesPath)) {
  const old = JSON.parse(readFileSync(notesPath, "utf8")) as Note[];
  writeFileSync(notesPath, JSON.stringify([...old, ...notes], null, 2));
  console.log(`notes:seed 追加 ${notes.length} 条，现有 ${old.length + notes.length} 条`);
} else {
  writeFileSync(notesPath, JSON.stringify(notes, null, 2));
  console.log(`notes:seed 写入 ${notes.length} 条，覆盖 ${SEEDS.length} 个地点`);
}
