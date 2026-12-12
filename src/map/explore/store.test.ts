import test from "node:test";
import assert from "node:assert/strict";
import { createExploreState, exploreReducer, getEquippedTitle, getOwner, EXPLORE_MAX_STORIES, EXPLORE_MAX_VISITS, type ExplorePlace, type ExploreState } from "./model";
import { EXPLORE_STORAGE_KEY, loadExploreState, saveExploreState } from "./store";

const places: ExplorePlace[] = [
  { id: "library", name: "主校区图书馆", category: "学习", coordinates: [114.4059363, 30.5146954], achievement: "无敌卷王锦旗", description: "真实地点", featured: true },
  { id: "southgate", name: "南大门", category: "生活", coordinates: [114.414, 30.503], achievement: "校园开荒者", description: "真实地点" },
];
const day = new Date(2026, 11, 12, 12).toISOString();
class MemoryStorage {
  values = new Map<string, string>();
  writes: string[] = [];
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.writes.push(key); this.values.set(key, value); }
}
function earnedState(): ExploreState {
  let state = createExploreState(places, false);
  state = exploreReducer(state, { type: "visit", placeId: "southgate", at: day }, places);
  state = exploreReducer(state, { type: "publish", placeId: "southgate", title: "今天的南门", body: "我主动记录的到访，不是 GPS 验证。", at: day }, places);
  state = exploreReducer(state, { type: "toggle-like", storyId: state.stories[0].id, at: day }, places);
  return exploreReducer(state, { type: "equip-title", placeId: "southgate" }, places);
}

test("empty storage creates a local preview without writing or touching other app keys", () => {
  const storage = new MemoryStorage();
  storage.values.set("mycar", "keep");
  const loaded = loadExploreState(storage, places);
  assert.equal(EXPLORE_STORAGE_KEY, "hustmap-explore-v1");
  assert.equal(loaded.canPersist, true);
  assert.equal(loaded.notice, undefined);
  assert.equal(loaded.state.visits.length, 0);
  assert.equal(loaded.state.achievements.length, 0);
  assert.deepEqual(storage.writes, []);
  assert.equal(storage.values.get("mycar"), "keep");
});

test("round-trip restores stories, personal votes, daily visits, ownership and an earned equipped title", () => {
  const storage = new MemoryStorage(), state = earnedState();
  assert.deepEqual(saveExploreState(storage, state), { ok: true });
  const loaded = loadExploreState(storage, places);
  assert.equal(loaded.canPersist, true);
  assert.deepEqual(loaded.state, state);
  assert.equal(getOwner(loaded.state, "southgate")?.authorId, state.currentUser.id);
  assert.equal(getEquippedTitle(loaded.state), "校园开荒者");
  assert.deepEqual(storage.writes, [EXPLORE_STORAGE_KEY]);
  const tomorrow = new Date(2026, 11, 13, 12).toISOString();
  assert.throws(() => exploreReducer(loaded.state, { type: "publish", placeId: "southgate", title: "次日", body: "不能沿用昨日到访", at: tomorrow }, places), /今天/);
  loaded.state.stories[0].body = "只改恢复后的副本";
  assert.notEqual(loaded.state.stories[0].body, state.stories[0].body);
});

test("a tied incumbent and permanent badge survive reload after losing the last like", () => {
  const storage = new MemoryStorage();
  let state = earnedState();
  state = exploreReducer(state, { type: "toggle-like", storyId: state.stories[0].id, at: day }, places);
  assert.equal(getOwner(state, "southgate"), null);
  saveExploreState(storage, state);
  let loaded = loadExploreState(storage, places);
  assert.equal(loaded.canPersist, true);
  assert.equal(loaded.state.achievements.length, 1);
  assert.equal(getEquippedTitle(loaded.state), "校园开荒者");
  state = createExploreState(places);
  state.owners.library = "library-yun";
  saveExploreState(storage, state);
  loaded = loadExploreState(storage, places);
  assert.equal(loaded.canPersist, true);
  assert.equal(getOwner(loaded.state, "library")?.id, "library-yun", "equal-score incumbent is not reset to seed array order");
});

test("bad or incompatible archives stay untouched and disable automatic persistence", () => {
  for (const raw of ["", "{broken", "null", "[]", JSON.stringify({ ...createExploreState(places), version: 2 })]) {
    const storage = new MemoryStorage(); storage.values.set(EXPLORE_STORAGE_KEY, raw);
    const loaded = loadExploreState(storage, places);
    assert.equal(loaded.canPersist, false);
    assert.match(loaded.notice ?? "", /原记录已保留/);
    assert.equal(storage.values.get(EXPLORE_STORAGE_KEY), raw);
    assert.deepEqual(storage.writes, []);
    assert.equal(loaded.state.visits.length, 0);
  }
  const storage = new MemoryStorage(); saveExploreState(storage, earnedState());
  const original = storage.values.get(EXPLORE_STORAGE_KEY), writes = storage.writes.length;
  const loaded = loadExploreState(storage, [places[0]]);
  assert.equal(loaded.canPersist, false, "a removed GIS binding cannot silently discard personal records");
  assert.equal(storage.values.get(EXPLORE_STORAGE_KEY), original);
  assert.equal(storage.writes.length, writes);
});

test("malformed record references, text, dates, votes and image payloads are rejected without overwriting", () => {
  const edits: ((state: any) => void)[] = [
    (s) => { s.currentUser.id = "__proto__"; },
    (s) => { s.stories[0].likes = -1; },
    (s) => { s.stories[0].likes = Number.MAX_SAFE_INTEGER + 1; },
    (s) => { s.stories[0].title = "字".repeat(33); },
    (s) => { s.stories[0].body = "字".repeat(501); },
    (s) => { s.stories[0].createdAt = "2026-02-30T12:00:00.000Z"; },
    (s) => { delete s.stories[0].createdAt; },
    (s) => { s.stories[0].placeId = "unbound"; },
    (s) => { s.stories.push({ ...s.stories[0] }); },
    (s) => { s.stories[0].image = "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="; },
    (s) => { s.stories[0].image = "https://example.com/tracker.png"; },
    (s) => { s.stories[0].image = "data:image/png;base64,AAAA"; },
    (s) => { s.likedStoryIds.push(s.likedStoryIds[0]); },
    (s) => { s.likedStoryIds = ["missing"]; },
    (s) => { s.owners.southgate = "missing"; },
    (s) => { delete s.owners.southgate; },
    (s) => { s.visits.push({ ...s.visits[0] }); },
    (s) => { s.visits[0].kind = "gps"; },
    (s) => { delete s.visits[0].at; },
    (s) => { s.achievements[0].title = "伪造称号"; },
    (s) => { s.achievements.push({ ...s.achievements[0] }); },
    (s) => { delete s.achievements[0].at; },
    (s) => { s.equippedTitleId = "library"; },
  ];
  for (const edit of edits) {
    const saved = structuredClone(earnedState()); edit(saved);
    const raw = JSON.stringify(saved), storage = new MemoryStorage(); storage.values.set(EXPLORE_STORAGE_KEY, raw);
    const loaded = loadExploreState(storage, places);
    assert.equal(loaded.canPersist, false, edit.toString());
    assert.ok(loaded.notice);
    assert.equal(storage.values.get(EXPLORE_STORAGE_KEY), raw);
    assert.equal(storage.writes.length, 0);
  }
});

test("read restrictions and quota failures report memory-only or unsaved state, preserving the previous archive", () => {
  const inaccessible = loadExploreState({ getItem() { throw new Error("blocked"); } }, places);
  assert.equal(inaccessible.canPersist, false);
  assert.match(inaccessible.notice ?? "", /内存/);
  let original = "previous archive";
  const quota = saveExploreState({ setItem() { throw new Error("QuotaExceededError"); } }, earnedState());
  assert.equal(quota.ok, false);
  assert.match(quota.notice ?? "", /未保存/);
  const oversized = { ...earnedState(), stories: [{ ...earnedState().stories[0], image: "x".repeat(4_000_001) }] };
  const size = saveExploreState({ setItem(_key, value) { original = value; } }, oversized);
  assert.equal(size.ok, false);
  assert.match(size.notice ?? "", /未保存/);
  assert.equal(original, "previous archive");
});

test("an archive at both record limits saves and restores, while excess entries never replace it", () => {
  const state: ExploreState = { ...createExploreState(places, false),
    stories: Array.from({ length: EXPLORE_MAX_STORIES }, (_, index) => ({
      id: `story-${index}`, placeId: "southgate", authorId: "me", author: "小喻", title: "保留的故事", body: "本机记录。", likes: 0, createdAt: day,
    })),
    visits: Array.from({ length: EXPLORE_MAX_VISITS }, (_, index) => ({
      placeId: "southgate", at: new Date(Date.UTC(1970, 0, index + 1, 12)).toISOString(), kind: "manual",
    })),
  };
  const storage = new MemoryStorage();
  assert.equal(saveExploreState(storage, state).ok, true);
  const original = storage.values.get(EXPLORE_STORAGE_KEY)!;
  assert.ok(original.length < 4_000_000, "the fixture tests record count separately from character capacity");
  const restored = loadExploreState(storage, places);
  assert.equal(restored.canPersist, true);
  assert.deepEqual(restored.state, state);
  for (const oversized of [
    { ...state, stories: [...state.stories, { ...state.stories[0], id: "story-over-limit" }] },
    { ...state, visits: [...state.visits, { placeId: "southgate", at: day, kind: "manual" }] },
  ]) {
    const writes = storage.writes.length;
    const saved = saveExploreState(storage, oversized);
    assert.equal(saved.ok, false);
    assert.match(saved.notice ?? "", /上限.*未保存.*已有记录保留/);
    assert.equal(storage.writes.length, writes);
    assert.equal(storage.values.get(EXPLORE_STORAGE_KEY), original);
    const raw = JSON.stringify(oversized), invalid = new MemoryStorage();
    invalid.values.set(EXPLORE_STORAGE_KEY, raw);
    assert.equal(loadExploreState(invalid, places).canPersist, false);
    assert.equal(invalid.values.get(EXPLORE_STORAGE_KEY), raw, "over-limit archives remain untouched");
    assert.equal(invalid.writes.length, 0);
  }
});
