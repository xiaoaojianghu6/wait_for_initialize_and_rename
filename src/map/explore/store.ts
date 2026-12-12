import {
  createExploreState, exploreLocalDay, exploreText, exploreTimestamp, getOwner, getStories, validExploreImage,
  EXPLORE_MAX_STORIES, EXPLORE_MAX_VISITS,
  type ExplorePlace, type ExploreState,
} from "./model";

export const EXPLORE_STORAGE_KEY = "hustmap-explore-v1";
const MAX_STORAGE_CHARS = 4_000_000;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_/:.-]{0,119}$/.test(value);
function check(value: unknown): asserts value { if (!value) throw new Error("存档结构无效"); }
function text(value: unknown, max: number): string {
  const result = exploreText(value, max, "存档文字");
  check(result === value);
  return result;
}

function restore(raw: string, places: readonly ExplorePlace[]): ExploreState {
  check(raw.length <= MAX_STORAGE_CHARS);
  const saved: unknown = JSON.parse(raw);
  check(record(saved) && saved.version === 1 && record(saved.currentUser));
  check(validId(saved.currentUser.id));
  const currentUser = { id: saved.currentUser.id, name: text(saved.currentUser.name, 80) };
  check(Array.isArray(saved.stories) && saved.stories.length <= EXPLORE_MAX_STORIES);
  check(Array.isArray(saved.likedStoryIds) && Array.isArray(saved.visits) && saved.visits.length <= EXPLORE_MAX_VISITS);
  check(Array.isArray(saved.achievements) && record(saved.owners) && typeof saved.equippedTitleId === "string");
  const catalogue = new Map(places.map((place) => [place.id, place]));
  const storyIds = new Set<string>();
  const stories: ExploreState["stories"] = saved.stories.map((story: unknown) => {
    check(record(story) && validId(story.id) && !storyIds.has(story.id) && typeof story.placeId === "string" && catalogue.has(story.placeId));
    check(validId(story.authorId) && Number.isSafeInteger(story.likes) && Number(story.likes) >= 0);
    check(typeof story.createdAt === "string");
    check(story.demo === undefined || typeof story.demo === "boolean");
    check(story.image === undefined || typeof story.image === "string");
    check(validExploreImage(story.image));
    storyIds.add(story.id);
    return { id: story.id, placeId: story.placeId, authorId: story.authorId, author: text(story.author, 80),
      title: text(story.title, 32), body: text(story.body, 500), likes: Number(story.likes), createdAt: exploreTimestamp(story.createdAt as string),
      ...(story.image ? { image: story.image } : {}), ...(story.demo !== undefined ? { demo: story.demo } : {}),
    };
  });
  const likes = new Set<string>();
  const likedStoryIds: string[] = saved.likedStoryIds.map((id: unknown) => {
    check(typeof id === "string" && storyIds.has(id) && !likes.has(id) && stories.some((story) => story.id === id && story.likes > 0));
    likes.add(id); return id;
  });
  const visitKeys = new Set<string>();
  const visits: ExploreState["visits"] = saved.visits.map((visit: unknown) => {
    check(record(visit) && typeof visit.placeId === "string" && catalogue.has(visit.placeId) && visit.kind === "manual" && typeof visit.at === "string");
    const at = exploreTimestamp(visit.at as string), key = `${visit.placeId}:${exploreLocalDay(at)}`;
    check(!visitKeys.has(key)); visitKeys.add(key);
    return { placeId: visit.placeId, at, kind: "manual" };
  });
  const badgeIds = new Set<string>();
  const achievements: ExploreState["achievements"] = saved.achievements.map((badge: unknown) => {
    check(record(badge) && typeof badge.placeId === "string" && catalogue.has(badge.placeId) && !badgeIds.has(badge.placeId));
    check(typeof badge.at === "string");
    check(badge.title === catalogue.get(badge.placeId)!.achievement); badgeIds.add(badge.placeId);
    return { placeId: badge.placeId, title: text(badge.title, 80), at: exploreTimestamp(badge.at as string) };
  });
  check(saved.equippedTitleId === "" || badgeIds.has(saved.equippedTitleId));
  const owners: Record<string, string> = {};
  for (const [placeId, id] of Object.entries(saved.owners)) {
    check(catalogue.has(placeId) && typeof id === "string" && stories.some((story) => story.id === id && story.placeId === placeId && story.likes > 0));
    owners[placeId] = id;
  }
  const state: ExploreState = { version: 1, currentUser, stories, likedStoryIds, owners, visits, achievements, equippedTitleId: saved.equippedTitleId };
  // Restore incumbents only at the highest score, including the reference's tie rule.
  for (const place of places) {
    const best = getStories(state, place.id)[0], owner = getOwner(state, place.id);
    check(best?.likes > 0 ? owner?.likes === best.likes : !owner);
  }
  return state;
}

export function loadExploreState(storage: Pick<Storage, "getItem">, places: readonly ExplorePlace[]): { state: ExploreState; notice?: string; canPersist: boolean } {
  let raw: string | null;
  try { raw = storage.getItem(EXPLORE_STORAGE_KEY); }
  catch { return { state: createExploreState(places), canPersist: false, notice: "无法读取本机探索记录，本次仅在内存中体验，不会覆盖原记录。" }; }
  if (raw === null) return { state: createExploreState(places), canPersist: true };
  try { return { state: restore(raw, places), canPersist: true }; }
  catch { return { state: createExploreState(places), canPersist: false, notice: "本机探索存档无法安全恢复，原记录已保留；本次仅在内存中体验，不会自动覆盖。" }; }
}

export function saveExploreState(storage: Pick<Storage, "setItem">, state: ExploreState): { ok: boolean; notice?: string } {
  try {
    if (state.stories.length > EXPLORE_MAX_STORIES || state.visits.length > EXPLORE_MAX_VISITS) {
      return { ok: false, notice: "探索记录条数超过本机存档上限，本次更改未保存，已有记录保留。" };
    }
    const raw = JSON.stringify(state);
    if (raw.length > MAX_STORAGE_CHARS) return { ok: false, notice: "探索记录和照片过大，本次更改未保存；请保留本页。" };
    storage.setItem(EXPLORE_STORAGE_KEY, raw);
    return { ok: true };
  } catch { return { ok: false, notice: "浏览器存储不可用或空间不足，本次更改未保存；请保留本页。" }; }
}
