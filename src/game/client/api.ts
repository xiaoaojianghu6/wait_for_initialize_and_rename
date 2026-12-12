/**
 * 前端访问游戏接口的唯一入口：统一解包 {ok,data} / {ok,error}，
 * 页面里只拿数据、只处理异常，不重复写 fetch 和错误分支。
 */

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  let body: Envelope<T>;
  try {
    body = (await res.json()) as Envelope<T>;
  } catch {
    throw new Error(`接口返回的不是 JSON（${res.status}）`);
  }
  if (!body.ok) throw new Error(body.error?.message ?? "请求失败");
  return body.data;
}

export type StoryView = {
  id: string;
  placeId: string;
  authorId: string;
  author: string;
  title: string;
  body: string;
  image: string;
  likes: number;
  liked: boolean;
  createdAt: string;
};

export type PlaceView = {
  id: string;
  name: string;
  tier: number;
  blurb: string;
  category: string;
  kind: string;
  sprite: string | null;
  source: string;
  x: number;
  y: number;
  lng: number;
  lat: number;
  building: string | null;
  achievement: string;
  stampArt: string;
  visited: boolean;
};

export type QuestStepView = {
  type: string;
  placeId: string | null;
  placeName: string | null;
  label: string;
  done: boolean;
  current: boolean;
  concealed: boolean;
};

export type QuestView = {
  id: string;
  name: string;
  kind: string;
  reward: string;
  art: string;
  intro: string;
  phase: "available" | "active" | "ready" | "claimed";
  phaseLabel: string;
  step: number;
  total: number;
  steps: QuestStepView[];
  clue: string | null;
  guessOptions: { id: string; name: string }[];
  wrongHint: string | null;
  next: { action: "accept" | "guess" | "visit" | "publish" | "claim"; placeId: string | null; label: string | null } | null;
  trackerText: string;
};

export type RouteView = { meters: number; minutes: number; coords: [number, number][] };

export type MeView = {
  id: string;
  name: string;
  look: string;
  tone: string;
  item: string;
  squadId: string | null;
  titlePlaceId: string;
  title: string;
  currentPlaceId: string | null;
  demo: boolean;
  createdAt: string;
  summary: { visitedCount: number; storyCount: number; ownedCount: number; achievementCount: number };
  achievements: { placeId: string; placeName: string; title: string; art: string; at: string }[];
  questStamps: { questId: string; name: string; art: string; at: string }[];
  specialStamps: { day: string; kind: string; title: string; art: string; at: string }[];
  titleOptions: { id: string; title: string }[];
  preferences: { totalVisits: number; categories: { category: string; count: number }[] };
  myStories: MyStoryView[];
  /** 今天的到访时间线（足迹页用） */
  todayVisits: { placeId: string; placeName: string; at: string }[];
};

export type MyStoryView = {
  id: string;
  title: string;
  placeId: string;
  placeName: string;
  likes: number;
  createdAt: string;
};

export type SquadActivityView = {
  squad: { id: string; name: string; motto: string };
  day: string;
  checkpoints: {
    placeId: string;
    name: string;
    x: number;
    y: number;
    members: { id: string; name: string; look: string; tone: string; item: string }[];
  }[];
  done: number;
  total: number;
  mineId: string;
};

export type SquadView = {
  id: string;
  name: string;
  motto: string;
  members: { id: string; name: string; look: string; tone: string; item: string }[];
};

export type LessonView = {
  course: string;
  startPeriod: number;
  endPeriod: number;
  startTime: string | null;
  endTime: string | null;
  teacher: string | null;
  location: string | null;
  placeId: string | null;
  placeName: string | null;
};

export type MatchView = {
  id: number;
  title: string;
  location: string;
  placeId: string | null;
  placeName: string | null;
  start: string;
  end: string;
  slots: number;
  level: [number, number];
  organiser: string;
  joined: number;
};

export type HotView = {
  id: string;
  title: string;
  excerpt: string;
  likes: number;
  comments: number;
  publishedAt: string;
  placeId: string | null;
  placeName: string | null;
};

export type BingyanView = {
  hasKey: boolean;
  me: { nickname: string; avatar: string | null; major: string | null; campus: string | null } | null;
  today: string;
  day: { date: string; weekday: number; week: number; inTerm: boolean } | null;
  lessons: LessonView[];
  matches: MatchView[];
  posts: HotView[];
  degraded: { schedule: string | null; badminton: string | null; hot: string | null };
};

export type PeopleView = {
  id: string;
  name: string;
  look: string;
  tone: string;
  item: string;
  squadName: string | null;
  shared: number;
  sharedPlaces: string[];
};

export type Bootstrap = {
  squadActivity: SquadActivityView | null;
  notices: { id: string; text: string; at: string; placeId: string }[];
  places: PlaceView[];
  meta: { width: number; height: number; metersPerPixel: number; origin: { lng: number; lat: number }; kx: number; ky: number };
  me: MeView;
  quests: QuestView[];
  squads: SquadView[];
  people: PeopleView[];
  storiesByPlace: Record<
    string,
    {
      count: number;
      mine: StoryView[];
      ownerId: string | null;
      ownerName: string | null;
      ownerLikes: number;
      topStory: { id: string; title: string; author: string; likes: number; liked: boolean } | null;
    }
  >;
  mail: { total: number; byPlace: Record<string, number> };
};

export type PlaceDetail = {
  place: PlaceView & { visitCount: number; storyCount: number };
  stories: StoryView[];
  owner: { storyId: string; authorId: string; author: string; title: string; likes: number } | null;
  visit: { placeId: string; at: string; day: string; kind: string } | null;
  achievement: { placeId: string; placeName: string; title: string; art: string; at: string } | null;
};

export type AvatarOptionsView = {
  look: Record<string, string>;
  tone: Record<string, string>;
  item: Record<string, string>;
};

export type SessionView = {
  player: MeView;
  players: (MeView & { demo?: boolean })[];
  avatarOptions: AvatarOptionsView;
};

export type WeatherView = { temp: number; code: number; isDay: boolean; at: number; source: string };

export const api = {
  bootstrap: () => request<Bootstrap>("/api/game/bootstrap"),
  place: (id: string) => request<PlaceDetail>(`/api/game/places/${encodeURIComponent(id)}`),
  patchPlace: (id: string, fields: { name?: string; blurb?: string }) =>
    request<{ id: string; name?: string; blurb?: string }>(`/api/game/places/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(fields),
    }),
  createPlace: (bid: string, name: string, blurb?: string) =>
    request<{ id: string; name: string; blurb: string; tier: number; x: number; y: number }>("/api/game/places", {
      method: "POST",
      body: JSON.stringify({ bid, name, blurb }),
    }),
  deletePlace: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/api/game/places/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** 到访；带上设备定位时服务端会核验是否人在现场（geo 字段） */
  visit: (placeId: string, geo?: { lng: number; lat: number; accuracy: number }) =>
    request<{
      visit: unknown;
      created: boolean;
      special: { kind: string; title: string; fresh: boolean } | null;
      geo: { meters: number; onsite: boolean } | null;
    }>("/api/game/visit", { method: "POST", body: JSON.stringify({ placeId, ...geo }) }),
  publish: (placeId: string, title: string, body: string, image = "") =>
    request<StoryView>("/api/game/stories", { method: "POST", body: JSON.stringify({ placeId, title, body, image }) }),
  like: (storyId: string) => request<{ likes: number; liked: boolean }>(`/api/game/stories/${encodeURIComponent(storyId)}/like`, { method: "POST" }),
  quest: (id: string, action: "accept" | "answer" | "claim", placeId?: string) =>
    request<QuestView>(`/api/game/quests/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      body: JSON.stringify(placeId ? { placeId } : {}),
    }),
  createSquad: (name: string) =>
    request<{ squad: { id: string; name: string; motto: string }; me: MeView }>("/api/game/squads", {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  me: (patch: Record<string, unknown>) => request<MeView>("/api/game/me", { method: "PATCH", body: JSON.stringify(patch) }),
  route: (from: string, to: string) =>
    request<RouteView>(`/api/game/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  /** 从设备实时位置出发的路线；from 只作兜底标识 */
  /** 从设备实时位置走到某个地点 */
  routeFromPoint: (lng: number, lat: number, to: string) =>
    request<RouteView>(`/api/game/route?to=${encodeURIComponent(to)}&fromLng=${lng}&fromLat=${lat}`),
  bingyan: () => request<BingyanView>("/api/game/bingyan"),
  weather: () => request<WeatherView>("/api/game/weather"),
  session: () => request<SessionView>("/api/game/session"),
};
