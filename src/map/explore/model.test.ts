import test from "node:test";
import assert from "node:assert/strict";
import {
  createExploreState, exploreReducer, getEquippedTitle, getOwner, getProfilePreferences, getStories,
  getSummary, getTodayVisits, EXPLORE_IMAGE_MAX_CHARS, EXPLORE_MAX_STORIES, EXPLORE_MAX_VISITS,
  type ExplorePlace, type ExploreState,
} from "./model";

const places: ExplorePlace[] = [
  { id: "library", name: "主校区图书馆", category: "学习", coordinates: [114.4059363, 30.5146954], achievement: "无敌卷王锦旗", description: "真实地点", featured: true },
  { id: "southgate", name: "南大门", category: "生活", coordinates: [114.414, 30.503], achievement: "校园开荒者", description: "真实地点" },
  { id: "gym", name: "光谷体育馆", category: "运动", coordinates: [114.4126871, 30.5103879], achievement: "运动能量王", description: "真实地点" },
];
const day = new Date(2026, 11, 12, 12).toISOString();
const later = new Date(2026, 11, 12, 20).toISOString();
const tomorrow = new Date(2026, 11, 13, 12).toISOString();
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMQAAAABJRU5ErkJggg==";
function freeze<T>(value: T): T {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
const visit = (state: ExploreState, placeId = "southgate", at = day) => exploreReducer(state, { type: "visit", placeId, at }, places);
const publish = (state: ExploreState, placeId = "southgate", at = day) => exploreReducer(state, { type: "publish", placeId, title: "今天的校园", body: "手动到访后的一段故事。", at }, places);

test("demo stories are seeded only for supplied semantic places and never invent my personal history", () => {
  const before = JSON.stringify(places);
  const state = createExploreState(places);
  assert.equal(state.stories.length, 4, "three library stories plus the actual gym; absent reference places are skipped");
  assert.ok(state.stories.every((story) => story.demo === true && story.authorId !== state.currentUser.id));
  assert.ok(state.stories.every((story) => places.some((place) => place.id === story.placeId)));
  assert.deepEqual(getSummary(state), { visited: 0, occupied: 0, achievements: 0 });
  assert.equal(state.stories.filter((story) => story.authorId === state.currentUser.id).length, 0);
  assert.deepEqual(state.visits, []);
  assert.equal(getEquippedTitle(state), "校园探索者");
  assert.equal(getOwner(state, "library")?.id, "library-owner");
  assert.equal(JSON.stringify(places), before);
  assert.deepEqual(createExploreState(places, false).stories, []);
  assert.deepEqual(createExploreState([]).stories, []);
  const independent = createExploreState(places);
  independent.stories[0].likes = 0;
  assert.equal(state.stories[0].likes, 128, "initial states do not share mutable seed objects");
});

test("manual visits deduplicate by local calendar day and preserve the original visit time", () => {
  const original = freeze(createExploreState(places, false));
  const first = freeze(visit(original));
  assert.equal(original.visits.length, 0);
  assert.deepEqual(first.visits, [{ placeId: "southgate", at: day, kind: "manual" }]);
  assert.equal(visit(first, "southgate", later), first);
  const nextDay = visit(first, "southgate", tomorrow);
  assert.equal(nextDay.visits.length, 2);
  assert.equal(getTodayVisits(nextDay, day).length, 1);
  assert.equal(getTodayVisits(nextDay, tomorrow).length, 1);
  assert.equal(getSummary(nextDay).visited, 1, "profile counts unique places, not visit days");
  assert.throws(() => visit(first, "invented"), /地点/);
  assert.throws(() => visit(first, "southgate", "2026-02-30T12:00:00.000Z"), /日期/);
  assert.throws(() => visit(first, "southgate", "2026-12-12"), /日期/);
});

test("publishing needs this place's manual visit today, not yesterday's visit or a synthetic GPS record", () => {
  const initial = createExploreState(places, false);
  assert.throws(() => publish(initial), /手动.*非 GPS/);
  const arrived = visit(initial);
  assert.throws(() => publish(arrived, "library"), /手动/);
  assert.throws(() => publish(arrived, "southgate", tomorrow), /今天/);
  assert.throws(() => publish({ ...arrived, visits: arrived.visits.map((item) => ({ ...item, kind: "gps" })) }), /手动/);
  const state = publish(freeze(arrived));
  assert.equal(state.stories.length, 1);
  assert.equal(state.stories[0].authorId, state.currentUser.id);
  assert.equal(state.stories[0].likes, 0);
  assert.equal(state.stories[0].demo, undefined);
  assert.equal(getOwner(state, "southgate"), null);
  assert.equal(state.achievements.length, 0, "publishing alone does not award a flag or badge");
  assert.equal(publish(visit(state, "southgate", tomorrow), "southgate", tomorrow).stories.length, 2);
});

test("title, body, image capacity and supported local photo formats are checked before publishing", () => {
  const state = freeze(visit(createExploreState(places, false)));
  const input = { type: "publish" as const, placeId: "southgate", title: "  完整标题  ", body: "  正文  ", image: png, at: day };
  const published = exploreReducer(state, input, places).stories[0];
  assert.equal(published.title, "完整标题");
  assert.equal(published.body, "正文");
  assert.equal(published.image, png);
  for (const change of [{ title: " " }, { title: "字".repeat(33) }, { body: "" }, { body: "字".repeat(501) },
    { image: "https://example.com/photo.jpg" }, { image: "blob:https://example.com/photo" },
    { image: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }, { image: "data:image/gif;base64,R0lGODlh" },
    { image: "data:image/png;base64,AAAA" }, { image: `data:image/png;base64,${"A".repeat(EXPLORE_IMAGE_MAX_CHARS)}` }]) {
    assert.throws(() => exploreReducer(state, { ...input, ...change }, places));
  }
  assert.equal(state.stories.length, 0, "failed operations do not mutate the source state");
});

test("self-like claims an empty place; removing its last like vacates the flag but keeps the badge and title", () => {
  const authored = freeze(publish(visit(createExploreState(places, false))));
  const id = authored.stories[0].id;
  const claimed = freeze(exploreReducer(authored, { type: "toggle-like", storyId: id, at: later }, places));
  assert.equal(authored.stories[0].likes, 0);
  assert.equal(getOwner(claimed, "southgate")?.authorId, claimed.currentUser.id);
  assert.deepEqual(getSummary(claimed), { visited: 1, occupied: 1, achievements: 1 });
  const equipped = freeze(exploreReducer(claimed, { type: "equip-title", placeId: "southgate" }, places));
  const lost = exploreReducer(equipped, { type: "toggle-like", storyId: id, at: later }, places);
  assert.equal(getOwner(lost, "southgate"), null);
  assert.deepEqual(lost.likedStoryIds, []);
  assert.equal(getEquippedTitle(lost), "校园开荒者");
  assert.equal(lost.achievements.length, 1);
  const regained = exploreReducer(lost, { type: "toggle-like", storyId: id, at: later }, places);
  assert.equal(regained.achievements.length, 1);
  assert.equal(getEquippedTitle(exploreReducer(regained, { type: "equip-title", placeId: null }, places)), "校园探索者");
  assert.throws(() => exploreReducer(regained, { type: "equip-title", placeId: "library" }, places), /先解锁/);
});

test("the incumbent keeps ties, changing to another author does not revoke earned achievements", () => {
  const base = createExploreState(places, false);
  const initial: ExploreState = freeze({ ...base, stories: [
    { id: "other", placeId: "library", authorId: "other-user", author: "同学", title: "原旗主", body: "示例", likes: 1, createdAt: day },
    { id: "mine", placeId: "library", authorId: "me", author: "小喻", title: "我的故事", body: "示例", likes: 1, createdAt: day },
  ], owners: { library: "other" } });
  const claimed = freeze(exploreReducer(initial, { type: "toggle-like", storyId: "mine", at: day }, places));
  assert.equal(getOwner(claimed, "library")?.id, "mine");
  const tied = freeze(exploreReducer(claimed, { type: "toggle-like", storyId: "mine", at: day }, places));
  assert.equal(getOwner(tied, "library")?.id, "mine", "undo returns to a tie and keeps the new incumbent");
  assert.deepEqual(getStories(tied, "library").map((story) => story.id), ["other", "mine"], "display sorting remains stable at equal likes");
  const lost = exploreReducer(tied, { type: "toggle-like", storyId: "other", at: day }, places);
  assert.equal(getOwner(lost, "library")?.id, "other");
  assert.equal(lost.achievements.length, 1);
  assert.equal(initial.stories[1].likes, 1);
  assert.equal(initial.achievements.length, 0);
});

test("selectors distinguish unique visited places, per-day visit preferences and a four-category catalogue", () => {
  let state = createExploreState(places, false);
  state = visit(state, "library");
  state = visit(state, "library", tomorrow);
  state = visit(state, "gym");
  state = visit(state, "southgate");
  const snapshot = JSON.stringify(state);
  assert.deepEqual(getSummary(state), { visited: 3, occupied: 0, achievements: 0 });
  assert.deepEqual(getProfilePreferences(freeze(state), places), [
    { category: "学习", count: 2 }, { category: "运动", count: 1 }, { category: "生活", count: 1 }, { category: "风景", count: 0 },
  ]);
  assert.equal(JSON.stringify(state), snapshot);
  assert.throws(() => exploreReducer(state, { type: "toggle-like", storyId: "missing", at: day }, places), /找不到/);
  const overflow = { ...state, stories: [{ id: "max", placeId: "library", authorId: "other", author: "同学", title: "满赞", body: "示例", likes: Number.MAX_SAFE_INTEGER, createdAt: day }] };
  assert.throws(() => exploreReducer(overflow, { type: "toggle-like", storyId: "max", at: day }, places), /上限/);
});

test("publishing reaches the restorable story limit and rejects only the next addition", () => {
  const arrived = visit(createExploreState(places, false));
  const available = freeze({ ...arrived, stories: Array.from({ length: EXPLORE_MAX_STORIES - 1 }, (_, index) => ({
    id: `story-${index}`, placeId: "southgate", authorId: "me", author: "小喻", title: "已有故事", body: "保留已有记录。", likes: 0, createdAt: day,
  })) });
  const full = freeze(publish(available));
  assert.equal(full.stories.length, EXPLORE_MAX_STORIES);
  assert.equal(available.stories.length, EXPLORE_MAX_STORIES - 1);
  assert.throws(() => publish(full), /故事.*上限.*已有记录保留/);
  const liked = exploreReducer(full, { type: "toggle-like", storyId: full.stories[0].id, at: day }, places);
  assert.equal(liked.stories.length, EXPLORE_MAX_STORIES, "existing stories remain usable at capacity");
  assert.equal(full.stories[0].likes, 0);
});

test("visits reach the restorable limit while duplicate confirmations still work at capacity", () => {
  const original = freeze({ ...createExploreState(places, false), visits: Array.from({ length: EXPLORE_MAX_VISITS - 1 }, (_, index) => ({
    placeId: "southgate", at: new Date(Date.UTC(1970, 0, index + 1, 12)).toISOString(), kind: "manual",
  })) });
  const full = freeze(visit(original));
  assert.equal(full.visits.length, EXPLORE_MAX_VISITS);
  assert.equal(original.visits.length, EXPLORE_MAX_VISITS - 1);
  assert.equal(visit(full, "southgate", later), full, "deduplicated confirmation does not need a new slot");
  assert.throws(() => visit(full, "southgate", tomorrow), /到访记录.*上限.*已有记录保留/);
});
