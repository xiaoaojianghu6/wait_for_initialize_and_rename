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
import { weatherStamp } from "./weather";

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
