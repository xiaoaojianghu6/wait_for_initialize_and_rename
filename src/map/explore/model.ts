/** Local exploration records decorate existing GIS places; a manual visit is not GPS verification. */
export type ExploreCategory = "学习" | "风景" | "运动" | "生活";
export type ExplorePlace = {
  id: string;
  name: string;
  category: ExploreCategory;
  coordinates: [number, number];
  displayCoordinates?: [number, number];
  buildingId?: string;
  sourcePlaceId?: number;
  achievement: string;
  description: string;
  featured?: boolean;
};
export type ExploreStory = {
  id: string;
  placeId: string;
  authorId: string;
  author: string;
  title: string;
  body: string;
  image?: string;
  likes: number;
  createdAt: string;
  demo?: boolean;
};
export type ExploreVisit = { placeId: string; at: string; kind: string };
export type ExploreAchievement = { placeId: string; title: string; at: string };
export type ExploreState = {
  version: 1;
  currentUser: { id: string; name: string };
  stories: ExploreStory[];
  likedStoryIds: string[];
  owners: Record<string, string>;
  visits: ExploreVisit[];
  achievements: ExploreAchievement[];
  equippedTitleId: string;
};
export type ExploreAction =
  | { type: "visit"; placeId: string; at?: string }
  | { type: "publish"; placeId: string; title: string; body: string; image?: string; at?: string }
  | { type: "toggle-like"; storyId: string; at?: string }
  | { type: "equip-title"; placeId: string | null };

export const EXPLORE_IMAGE_MAX_CHARS = 1_200_000;
/** Shared read/write limits keep a successfully saved archive restorable. */
export const EXPLORE_MAX_STORIES = 1000;
export const EXPLORE_MAX_VISITS = 20_000;
const CATEGORIES: readonly ExploreCategory[] = ["学习", "风景", "运动", "生活"];
const DEMO_STORIES = [
  ["library-owner", "library", "u-rain", "小雨", "我读书太猛了", "在三楼找到了靠窗的位置。今天读完了最后一章，也看见了树影慢慢爬过书页。", 128],
  ["library-yun", "library", "u-yun", "云同学", "开学后的第一本书", "给自己留一个安静的下午。从第一本书开始，把喜欢的日子一页页收好。", 128],
  ["library-challenger", "library", "u-aze", "阿泽", "今天也在偷偷升级", "终于搞懂了困扰我一周的题。走出图书馆时，感觉天都比昨天亮了一点。", 124],
  ["museum-first", "museum", "u-lin", "林同学", "在老照片里遇见华科", "校史馆里的一张张照片，把熟悉的道路变成了一段段新的故事。", 67],
  ["park-first", "park", "u-momo", "默默", "青年园的风有自己的节奏", "带上一本书，坐在长椅上，和树叶一起享受了半小时的发呆。", 86],
  ["park-second", "park", "u-orange", "橙子", "捡到一片秋天", "今天的任务是找到最漂亮的叶子。完成！", 52],
  ["west12-first", "west12", "u-zhi", "知知", "早八路上的一束光", "赶在铃声前走进教室，发现朝阳刚好落在空着的座位上。", 42],
  ["east9-first", "east9", "u-xing", "星野", "连廊尽头的小惊喜", "下课后多走了一层楼，收获了今天最好看的天空。", 74],
  ["field-first", "field", "u-pao", "跑跑", "三公里以后，烦恼下线", "晚风很舒服，跑道上的每一个人都在用自己的速度向前。", 95],
  ["gym-first", "gym", "u-qiu", "小球", "这次终于接住了", "和朋友打了一下午羽毛球。输赢不重要，一起笑到肚子疼才是正事。", 61],
  ["wutong-first", "wutong", "u-tong", "梧桐", "咖啡旁边写下一个新点子", "本来只是想歇一会儿，结果和朋友聊出了一个好玩的校园计划。", 58],
  ["lake-first", "lake", "u-blue", "蓝蓝", "把日落装进口袋", "今天的喻家湖有一整片橘子汽水色的天空，适合慢慢走，也适合不说话。", 109],
  ["mountain-first", "mountain", "u-shan", "山风", "走进森林的周末", "沿着小路爬上喻家山，才发现离宿舍这么近的地方，藏着这么多绿色。", 88],
] as const;

export function exploreTimestamp(value: string = new Date().toISOString()): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new Error("日期格式无效");
  return value;
}

export function exploreLocalDay(at: string): string {
  const date = new Date(exploreTimestamp(at));
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function validExploreImage(value: unknown): boolean {
  if (value === undefined || value === "") return true;
  if (typeof value !== "string" || value.length > EXPLORE_IMAGE_MAX_CHARS) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) return false;
  try {
    const head = atob(match[2].slice(0, 32));
    return match[1] === "png" ? head.startsWith("\x89PNG\r\n\x1a\n")
      : match[1] === "jpeg" ? head.startsWith("\xff\xd8\xff")
      : head.startsWith("RIFF") && head.slice(8, 12) === "WEBP";
  } catch { return false; }
}

export function exploreText(value: unknown, max: number, label: string): string {
  if (typeof value !== "string" || !value.trim() || Array.from(value.trim()).length > max) {
    throw new Error(`${label}需为 1–${max} 字`);
  }
  return value.trim();
}

export function getStories(state: ExploreState, placeId: string): ExploreStory[] {
  return state.stories.map((story, index) => ({ story, index })).filter(({ story }) => story.placeId === placeId)
    .sort((a, b) => b.story.likes - a.story.likes || a.index - b.index).map(({ story }) => story);
}

export function getOwner(state: ExploreState, placeId: string): ExploreStory | null {
  const ownerId = Object.prototype.hasOwnProperty.call(state.owners, placeId) ? state.owners[placeId] : undefined;
  return state.stories.find((story) => story.id === ownerId && story.placeId === placeId && story.likes > 0) ?? null;
}

function resolveOwner(state: ExploreState, placeId: string, previousOwnerId?: string): ExploreStory | null {
  const best = getStories(state, placeId)[0];
  if (!best || best.likes <= 0) return null;
  const incumbent = state.stories.find((story) => story.id === previousOwnerId && story.placeId === placeId && story.likes > 0);
  return incumbent?.likes === best.likes ? incumbent : best;
}

export function createExploreState(places: readonly ExplorePlace[], withDemoStories = true): ExploreState {
  const allowed = new Set(places.map((place) => place.id));
  const stories: ExploreStory[] = withDemoStories ? DEMO_STORIES.filter((seed) => allowed.has(seed[1])).map((seed) => ({
    id: seed[0], placeId: seed[1], authorId: seed[2], author: seed[3], title: seed[4], body: seed[5], likes: seed[6],
    createdAt: "2026-12-08T08:00:00.000Z", demo: true,
  })) : [];
  const state: ExploreState = {
    version: 1, currentUser: { id: "me", name: "小喻" }, stories, likedStoryIds: [], owners: {},
    visits: [], achievements: [], equippedTitleId: "",
  };
  for (const place of places) {
    const owner = resolveOwner(state, place.id);
    if (owner) state.owners[place.id] = owner.id;
  }
  return state;
}

export function getTodayVisits(state: ExploreState, at?: string): ExploreVisit[] {
  const day = exploreLocalDay(exploreTimestamp(at));
  return state.visits.filter((visit) => exploreLocalDay(visit.at) === day);
}

export function exploreReducer(state: ExploreState, action: ExploreAction, places: readonly ExplorePlace[]): ExploreState {
  if (action.type === "equip-title") {
    const id = action.placeId ?? "";
    if (id && !state.achievements.some((badge) => badge.placeId === id)) throw new Error("先解锁该地点成就，才能佩戴称号");
    return id === state.equippedTitleId ? state : { ...state, equippedTitleId: id };
  }
  const at = exploreTimestamp(action.at);
  if (action.type === "visit") {
    if (!places.some((place) => place.id === action.placeId)) throw new Error("找不到这个地点");
    if (getTodayVisits(state, at).some((visit) => visit.placeId === action.placeId)) return state;
    if (state.visits.length >= EXPLORE_MAX_VISITS) throw new Error("本机到访记录已达上限，本次未新增，已有记录保留");
    return { ...state, visits: [...state.visits, { placeId: action.placeId, at, kind: "manual" }] };
  }
  let placeId: string;
  let next: ExploreState;
  if (action.type === "publish") {
    if (!places.some((place) => place.id === action.placeId)) throw new Error("请选择有效地点");
    if (state.stories.length >= EXPLORE_MAX_STORIES) throw new Error("本机故事已达上限，本次未发布，已有记录保留");
    if (!getTodayVisits(state, at).some((visit) => visit.placeId === action.placeId && visit.kind === "manual")) {
      throw new Error("请先手动记录今天的到访；这是本机记录，非 GPS 验证");
    }
    const title = exploreText(action.title, 32, "标题"), body = exploreText(action.body, 500, "正文");
    if (!validExploreImage(action.image)) throw new Error("照片需为容量合适的 JPEG、PNG 或 WebP 本地图片");
    let id: string;
    do { id = `story-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`; }
    while (state.stories.some((story) => story.id === id));
    const story: ExploreStory = {
      id, placeId: action.placeId, authorId: state.currentUser.id, author: state.currentUser.name,
      title, body, likes: 0, createdAt: at, ...(action.image ? { image: action.image } : {}),
    };
    placeId = action.placeId;
    next = { ...state, stories: [...state.stories, story] };
  } else {
    const story = state.stories.find((entry) => entry.id === action.storyId);
    if (!story) throw new Error("找不到这个故事");
    if (!places.some((place) => place.id === story.placeId)) throw new Error("找不到这个地点");
    const liked = state.likedStoryIds.includes(story.id);
    if (!liked && story.likes >= Number.MAX_SAFE_INTEGER) throw new Error("点赞数量已达上限");
    placeId = story.placeId;
    next = { ...state,
      likedStoryIds: liked ? state.likedStoryIds.filter((id) => id !== story.id) : [...state.likedStoryIds, story.id],
      stories: state.stories.map((entry) => entry.id === story.id ? { ...entry, likes: Math.max(0, entry.likes + (liked ? -1 : 1)) } : entry),
    };
  }
  const previous = getOwner(state, placeId), owner = resolveOwner(next, placeId, previous?.id);
  next.owners = { ...state.owners };
  if (owner) next.owners[placeId] = owner.id;
  else delete next.owners[placeId];
  if (owner?.authorId === state.currentUser.id && previous?.authorId !== state.currentUser.id
    && !state.achievements.some((badge) => badge.placeId === placeId)) {
    const place = places.find((entry) => entry.id === placeId)!;
    next.achievements = [...state.achievements, { placeId, title: place.achievement, at }];
  }
  return next;
}

export function getSummary(state: ExploreState): { visited: number; occupied: number; achievements: number } {
  return {
    visited: new Set(state.visits.map((visit) => visit.placeId)).size,
    occupied: Object.keys(state.owners).filter((placeId) => getOwner(state, placeId)?.authorId === state.currentUser.id).length,
    achievements: state.achievements.length,
  };
}

export function getProfilePreferences(state: ExploreState, places: readonly ExplorePlace[]): { category: ExploreCategory; count: number }[] {
  const categories = new Map(places.map((place) => [place.id, place.category]));
  return CATEGORIES.map((category) => ({ category, count: state.visits.filter((visit) => categories.get(visit.placeId) === category).length }))
    .sort((a, b) => b.count - a.count);
}

export function getEquippedTitle(state: ExploreState): string {
  return state.achievements.find((badge) => badge.placeId === state.equippedTitleId)?.title ?? "校园探索者";
}
