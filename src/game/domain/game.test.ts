import assert from "node:assert/strict";
import test from "node:test";
import {
  acceptQuest,
  advanceQuests,
  answerGuess,
  claimQuest,
  findQuest,
  QUEST_DEFS,
  questState,
  resolveQuests,
  type PlaceRef,
} from "./quest";
import { localDay, planVisit } from "./visit";
import { resolveOwner, shouldAwardAchievement, toggleLike } from "./story";
import { weatherStamp, weatherIconName, weatherLabel } from "./weather";
import { pickCheckpoints } from "./squad-activity";
import { ARRIVE_RADIUS_M, distanceMeters, isFreshFix, judgeOnsite, parseGeoInput } from "./geo";

const PLACES: PlaceRef[] = [
  { id: "southgate", name: "南大门" },
  { id: "library", name: "主校区图书馆" },
  { id: "field", name: "中心操场" },
  { id: "lake", name: "喻家湖" },
  { id: "park", name: "青年园" },
];
const QUESTS = resolveQuests((name) => PLACES.find((place) => place.name === name) ?? null);

test("三张委托都能解析到地点", () => {
  assert.deepEqual(
    QUESTS.map((quest) => quest.def.id),
    QUEST_DEFS.map((quest) => quest.id),
  );
});

test("地点解析不到时整条委托隐藏，不抛错", () => {
  const partial = resolveQuests((name) => (name === "南大门" ? { id: "southgate", name } : null));
  assert.deepEqual(partial, []);
});

test("委托状态机：待接取 → 进行中 → 待领章 → 已收藏", () => {
  assert.equal(questState(undefined, 3).phase, "available");
  assert.equal(questState(0, 3).phase, "active");
  assert.equal(questState(2, 3).phase, "active");
  assert.equal(questState(3, 3).phase, "ready");
  assert.equal(questState("claimed", 3).phase, "claimed");
  assert.throws(() => claimQuest(undefined, 3), /委托还没完成/);
  assert.throws(() => acceptQuest(0, 3), /已经接过/);
  assert.equal(claimQuest(3, 3), "claimed");
});

test("到访按地点和自然日去重", () => {
  const first = planVisit([], "southgate", "2026-12-12T01:00:00.000Z", "walk");
  assert.equal(first.created, true);
  assert.equal(first.visit.day, "2026-12-12");
  const again = planVisit([first.visit], "southgate", "2026-12-12T09:00:00.000Z", "walk");
  assert.equal(again.created, false);
  assert.equal(again.visit.at, first.visit.at);
  const nextDay = planVisit([first.visit], "southgate", "2026-12-13T01:00:00.000Z", "walk");
  assert.equal(nextDay.created, true);
});

test("自然日按东八区切分", () => {
  assert.equal(localDay("2026-12-11T15:59:00.000Z"), "2026-12-11");
  assert.equal(localDay("2026-12-11T16:00:00.000Z"), "2026-12-12");
});

test("点赞：未赞加一，已赞减一且不为负", () => {
  assert.deepEqual(toggleLike({ likes: 0, liked: false }), { likes: 1, liked: true });
  assert.deepEqual(toggleLike({ likes: 1, liked: true }), { likes: 0, liked: false });
  assert.deepEqual(toggleLike({ likes: 0, liked: true }), { likes: 0, liked: false });
});

test("占领者：点赞最高，同分现任守擂，0 赞没有占领者", () => {
  const stories = [
    { id: "a", likes: 2 },
    { id: "b", likes: 2 },
  ];
  assert.equal(resolveOwner(stories, null)?.id, "a");
  assert.equal(resolveOwner(stories, "b")?.id, "b");
  assert.equal(resolveOwner([{ id: "a", likes: 0 }], "a"), null);
});

test("成为占领者才发成就，已经拿过的不再发", () => {
  const base = { playerId: "me", hasBadge: false };
  assert.equal(shouldAwardAchievement({ ...base, owner: { authorId: "me" }, previousOwner: null }), true);
  assert.equal(shouldAwardAchievement({ ...base, owner: { authorId: "other" }, previousOwner: null }), false);
  assert.equal(shouldAwardAchievement({ ...base, owner: { authorId: "me" }, previousOwner: { authorId: "me" } }), false);
  assert.equal(
    shouldAwardAchievement({ ...base, hasBadge: true, owner: { authorId: "me" }, previousOwner: null }),
    false,
  );
});

test("委托按事件推进：只有已接取、步骤对得上的才前进", () => {
  const starter = findQuest(QUESTS, "starter");
  const accepted = { starter: 0 };
  const first = advanceQuests(accepted, [starter], "visit", "library");
  assert.deepEqual(first.advanced, []);
  const hit = advanceQuests(accepted, [starter], "visit", "southgate");
  assert.deepEqual(hit.advanced, ["starter"]);
  assert.equal(hit.progress.starter, 1);
  const notAccepted = advanceQuests({}, [starter], "visit", "southgate");
  assert.deepEqual(notAccepted.advanced, []);
});

test("谜题委托：猜错不推进，猜中进下一步", () => {
  const riddle = findQuest(QUESTS, "riddle");
  const wrong = answerGuess(riddle, 0, "park");
  assert.equal(wrong.correct, false);
  const right = answerGuess(riddle, 0, "lake");
  assert.equal(right.correct, true);
  assert.equal(right.progress.riddle, 1);
  const thenVisit = advanceQuests({ riddle: 1 }, [riddle], "visit", "lake");
  assert.deepEqual(thenVisit.advanced, ["riddle"]);
  assert.equal(questState(thenVisit.progress.riddle, riddle.steps.length).phase, "ready");
});

test("天气限定章只认雨雪雾雷", () => {
  assert.equal(weatherStamp(3), null);
  assert.equal(weatherStamp(0), null);
  assert.equal(weatherStamp(61)?.title, "听雨章");
  assert.equal(weatherStamp(80)?.title, "听雨章");
  assert.equal(weatherStamp(73)?.title, "踏雪章");
  assert.equal(weatherStamp(45)?.title, "雾行章");
  assert.equal(weatherStamp(96)?.title, "雷雨章");
  assert.equal(weatherStamp(97)?.title, "雷雨章");
  assert.equal(weatherStamp(1.5), null);
});

test("小队路线：同一天同一个小队永远同一条，间距够、不重复", () => {
  const places = Array.from({ length: 40 }, (_, i) => ({
    id: `p${i}`,
    name: `地点${i}`,
    tier: i % 3 === 0 ? 1 : 2,
    x: (i % 8) * 90,
    y: Math.floor(i / 8) * 90,
  }));
  const a = pickCheckpoints(places, "squad-1:2026-12-12").map((p) => p.id);
  const b = pickCheckpoints(places, "squad-1:2026-12-12").map((p) => p.id);
  const c = pickCheckpoints(places, "squad-2:2026-12-12").map((p) => p.id);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(new Set(a).size, a.length);
  assert.equal(a.length, 3);
  // 三点两两间距不小于 140
  const picked = a.map((id) => places.find((p) => p.id === id)!);
  for (let i = 0; i < picked.length; i += 1) {
    for (let j = i + 1; j < picked.length; j += 1) {
      const gap = Math.hypot(picked[i].x - picked[j].x, picked[i].y - picked[j].y);
      assert.ok(gap >= 140, `间距 ${gap}`);
    }
  }
});

test("小队路线只从 tier<=2 的地点里选，地点不够时也能凑齐", () => {
  const few = [
    { id: "a", name: "A", tier: 1, x: 0, y: 0 },
    { id: "b", name: "B", tier: 3, x: 10, y: 10 },
    { id: "c", name: "C", tier: 2, x: 20, y: 20 },
  ];
  const picked = pickCheckpoints(few, "s", 2, 999).map((p) => p.id);
  // 间距凑不够时会放宽补位，但 tier3 永远不会被选
  assert.ok(picked.includes("a"));
  assert.ok(!picked.includes("b"));
  const relaxed = pickCheckpoints(few, "s", 2, 0).map((p) => p.id);
  assert.equal(new Set(relaxed).size, 2);
});

test("weatherIconName：毛毛雨配雨滴云，晴天白天才是太阳", () => {
  assert.equal(weatherIconName(51, true), "drizzle");
  assert.equal(weatherIconName(61, true), "rain");
  assert.equal(weatherIconName(0, true), "sun");
  assert.equal(weatherIconName(0, false), "moon");
  assert.equal(weatherIconName(3, true), "cloud");
  assert.equal(weatherIconName(45, true), "fog");
  assert.equal(weatherIconName(71, true), "snow");
  assert.equal(weatherIconName(95, true), "bolt");
});

test("weatherLabel：open-meteo code 折成中文", () => {
  assert.equal(weatherLabel(51, true), "毛毛雨");
  assert.equal(weatherLabel(0, false), "晴夜");
  assert.equal(weatherLabel(3, true), "阴");
});

test("现场核验：距离和精度都够才算人在现场", () => {
  const library = { lng: 114.4219, lat: 30.5135 };
  assert.equal(judgeOnsite(library, { ...library, accuracy: 15, at: 0 }).onsite, true);
  // 往东 0.0006° 约 58 米，仍在 100 米内
  const near = { lng: library.lng + 0.0006, lat: library.lat, accuracy: 20, at: 0 };
  const nearVerdict = judgeOnsite(library, near);
  assert.equal(nearVerdict.onsite, true);
  assert.ok(nearVerdict.meters > 50 && nearVerdict.meters < 65);
  // 往东 0.002° 约 192 米，超出阈值
  const far = judgeOnsite(library, { lng: library.lng + 0.002, lat: library.lat, accuracy: 20, at: 0 });
  assert.equal(far.onsite, false);
  assert.ok(far.meters > 180 && far.meters < 205);
  // 精度圈几百米（桌面按 IP 定位）时不下结论
  assert.equal(judgeOnsite(library, { ...library, accuracy: 5000, at: 0 }).onsite, false);
});

test("定位输入：经纬度成对且合法才接受", () => {
  assert.equal(parseGeoInput({}), null);
  const fix = parseGeoInput({ lng: 114.4, lat: 30.5, accuracy: 12 });
  assert.ok(fix);
  assert.equal(fix.lng, 114.4);
  assert.equal(fix.accuracy, 12);
  assert.throws(() => parseGeoInput({ lng: 114.4 }), /无效/);
  assert.throws(() => parseGeoInput({ lng: 200, lat: 30.5 }), /无效/);
  assert.throws(() => parseGeoInput({ lng: 114.4, lat: 95 }), /无效/);
});

test("定位结果 30 秒内算新鲜，过期或为空都不算", () => {
  const now = 1_000_000;
  const base = { lng: 114.4, lat: 30.5, accuracy: 5 };
  assert.equal(isFreshFix({ ...base, at: now - 10_000 }, now), true);
  assert.equal(isFreshFix({ ...base, at: now - 40_000 }, now), false);
  assert.equal(isFreshFix(null, now), false);
});

test("到达提示的距离阈值约等于校园里两栋楼的间距", () => {
  const gate = { lng: 114.408, lat: 30.5102 };
  const steps = { lng: 114.4084, lat: 30.5102 }; // 往东 0.0004° 约 38 米
  const far = { lng: 114.4092, lat: 30.5102 }; // 往东 0.0012° 约 115 米
  assert.ok(distanceMeters(gate, steps) <= ARRIVE_RADIUS_M);
  assert.ok(distanceMeters(gate, far) > ARRIVE_RADIUS_M);
});
