/**
 * 游戏服务：把领域规则和仓储拼成对外能力。
 *
 * 这里是唯一改数据的地方：每个写操作都在一个事务里，规则判断交给领域层，
 * 读写交给仓储，路由只负责校验入参和包装响应。
 *
 * 规则真值源是队友的原型（model.js / quests.js / profile.js），这里不增删规则。
 */

import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { readMapMeta } from "../../../../scripts/db/lib/places";
import {
  AVATAR_OPTIONS,
  avatarFor,
  defaultName,
  isAvatarItem,
  isAvatarLook,
  isAvatarTone,
  isValidPlayerId,
  normalizeName,
} from "../../domain/avatar";
import { ErrorCode, GameError } from "../../domain/errors";
import { placeTitle, stampArtFor, type StampArt } from "../../domain/place";
import {
  DEFAULT_TITLE,
  equipTitle,
  equippedTitle,
  getProfilePreferences,
  getSummary,
  type ProfilePreferences,
  type ProfileSummary,
} from "../../domain/profile";
import {
  acceptQuest,
  advanceQuests,
  answerGuess,
  CLAIM_HINT,
  claimQuest,
  correctHint,
  findQuest,
  QUEST_DEFS,
  questLinksAtPlace,
  questView,
  resolveQuests,
  type QuestLink,
  type QuestProgress,
  type QuestStepType,
  type QuestView,
  type ResolvedQuest,
} from "../../domain/quest";
import {
  assertAtPlace,
  shouldAwardAchievement,
  sortStories,
  toggleLike,
  validateStoryDraft,
} from "../../domain/story";
import type { Achievement, AvatarItem, AvatarLook, AvatarTone, Place, Player, Story, Visit } from "../../domain/types";
import { pickCheckpoints } from "../../domain/squad-activity";
import { judgeOnsite, type GeoFix, type OnsiteVerdict } from "../../domain/geo";
import { localDay, normalizeVisitKind, planVisit } from "../../domain/visit";
import { type WeatherStamp } from "../../domain/weather";
import { getGameDatabase } from "../db";
import { refreshOwner } from "../owner";
import { hasAchievement, insertAchievement, listAchievements } from "../repos/achievements";
import { listLetters, type Letter } from "../repos/mail";
import { findPlaceByName, getPlace, listPlaces } from "../repos/places";
import {
  getPlayer,
  insertPlayer,
  listDemoPlayers,
  listPlayers,
  updateCurrentPlace,
  updatePlayerProfile,
  updatePlayerSquad,
  updatePlayerTitle,
} from "../repos/players";
import { getProgress, listClaimed, listProgress, markClaimed, saveProgress } from "../repos/quests";
import { getSquad, insertSquad, listSquadMembers, listSquads, type SquadMember } from "../repos/squads";
import {
  addLike,
  countStoriesByPlace,
  getOwnerStoryId,
  getStory,
  hasLike,
  insertStory,
  listLikedStoryIds,
  listLikesOnMyStories,
  listOwners,
  listStoriesByAuthor,
  listStoriesByPlace,
  removeLike,
  topStoryByPlace,
} from "../repos/stories";
import {
  countVisitsByPlace,
  insertVisit,
  listVisits,
  markVisitOnsite,
  listVisitsAtPlace,
  visitedByPlayer,
  visitsOnDay,
} from "../repos/visits";
import { insertSpecialStamp, listSpecialStamps } from "../repos/special-stamps";
import { withTransaction } from "../sqlite";

/* ------------------------------------------------------------------ */
/* 对外形状                                                            */
/* ------------------------------------------------------------------ */

export type AvatarOptions = typeof AVATAR_OPTIONS;

export type PlayerBrief = {
  id: string;
  name: string;
  look: AvatarLook;
  tone: AvatarTone;
  item: AvatarItem;
  squadId: string | null;
};

export type AchievementView = {
  placeId: string;
  placeName: string;
  title: string;
  art: StampArt;
  at: string;
};

export type QuestStamp = { questId: string; name: string; art: StampArt; at: string };

export type MeView = PlayerBrief & {
  titlePlaceId: string;
  /** 佩戴中的称号 */
  title: string;
  currentPlaceId: string | null;
  demo: boolean;
  createdAt: string;
  summary: ProfileSummary;
  preferences: ProfilePreferences;
  achievements: AchievementView[];
  questStamps: QuestStamp[];
  /** 天气限定章：下雨、下雪、起雾、打雷的当天到访才盖得到 */
  specialStamps: { day: string; kind: string; title: string; art: string; at: string }[];
  /** 可选称号：默认称号 + 已解锁成就 */
  titleOptions: { id: string; title: string }[];
  /** 我写过的故事（手账里展示，最新在前） */
  myStories: { id: string; title: string; placeId: string; placeName: string; likes: number; createdAt: string }[];
  /** 今天的到访时间线（足迹页用，东八区当日） */
  todayVisits: { placeId: string; placeName: string; at: string }[];
};

export type StoryView = Story & { liked: boolean };

export type OwnerView = { storyId: string; authorId: string; author: string; title: string; likes: number };

export type PlaceView = Place & { achievement: string; stampArt: StampArt; visited: boolean };

export type PlaceDetail = {
  place: PlaceView & { visitCount: number; storyCount: number };
  stories: StoryView[];
  owner: OwnerView | null;
  /** 我最近一次到访 */
  visit: Visit | null;
  /** 我在这个地点的全部到访，最近的在前 */
  visits: Visit[];
  /** 我在这个地点的成就 */
  achievement: AchievementView | null;
  /** 挂在这个地点上的委托 */
  quests: QuestLink[];
};

export type StoriesByPlace = Record<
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

export type MailView = { letters: Letter[]; byPlace: Record<string, number>; total: number };

export type PeopleView = {
  id: string;
  name: string;
  look: AvatarLook;
  tone: AvatarTone;
  item: AvatarItem;
  squadName: string | null;
  shared: number;
  sharedPlaces: string[];
};

export type Bootstrap = {
  places: PlaceView[];
  meta: Record<string, unknown> | null;
  me: MeView;
  quests: QuestView[];
  squads: { id: string; name: string; motto: string; members: SquadMember[] }[];
  people: PeopleView[];
  storiesByPlace: StoriesByPlace;
  mail: MailView;
  squadActivity: SquadActivityView | null;
  notices: NoticeView[];
};

export type NoticeView = {
  id: string;
  text: string;
  at: string;
  placeId: string;
};

export type SquadActivityView = {
  squad: { id: string; name: string; motto: string };
  day: string;
  checkpoints: {
    placeId: string;
    name: string;
    x: number;
    y: number;
    members: PlayerBrief[];
  }[];
  done: number;
  total: number;
  mineId: string;
};

export type SessionView = { player: MeView; players: PlayerBrief[]; avatarOptions: AvatarOptions };

export type UpdateMeInput = {
  name?: string;
  look?: string;
  tone?: string;
  item?: string;
  title?: string;
  squadId?: string | null;
};

export type OwnerChangeView = { previousOwner: OwnerView | null; owner: OwnerView | null };

export type GameServiceOptions = {
  /** 现在几点；测试里可以固定时间 */
  now?: () => Date;
};

export type GameService = ReturnType<typeof createGameService>;

/* ------------------------------------------------------------------ */
/* 服务实现                                                            */
/* ------------------------------------------------------------------ */

export function createGameService(db: DatabaseSync, options: GameServiceOptions = {}) {
  const now = options.now ?? (() => new Date());
  const nowIso = (): string => now().toISOString();

  /* ---------- 读取辅助 ---------- */

  function requirePlayer(playerId: string): Player {
    const player = getPlayer(db, playerId);
    if (!player) throw new GameError(ErrorCode.PLAYER_NOT_FOUND, "找不到这个玩家", 404);
    return player;
  }

  function requirePlace(placeId: string): Place {
    const place = getPlace(db, placeId);
    if (!place) throw new GameError(ErrorCode.PLACE_NOT_FOUND, "找不到这个地点", 404);
    return place;
  }

  /** 委托定义里的地点名称在这里解析成地点 id；解析不到的委托不会出现在结果里 */
  function resolvedQuests(): ResolvedQuest[] {
    const byName = new Map(listPlaces(db).map((place) => [place.name, place]));
    return resolveQuests((name) => {
      const place = byName.get(name);
      return place ? { id: place.id, name: place.name } : null;
    });
  }

  function questViews(playerId: string): QuestView[] {
    const progress = listProgress(db, playerId);
    return resolvedQuests().map((quest) => questView(quest, progress[quest.def.id]));
  }

  /** 现任占领者：必须属于这个地点且还有点赞（照原型的 getOwner） */
  function currentOwner(placeId: string): Story | null {
    const storyId = getOwnerStoryId(db, placeId);
    if (!storyId) return null;
    const story = getStory(db, storyId);
    return story && story.placeId === placeId && story.likes > 0 ? story : null;
  }

  /* ---------- 视图 ---------- */

  function storyView(story: Story, liked: boolean): StoryView {
    return { ...story, liked };
  }

  function ownerView(story: Story | null): OwnerView | null {
    if (!story) return null;
    return { storyId: story.id, authorId: story.authorId, author: story.author, title: story.title, likes: story.likes };
  }

  function achievementView(achievement: Achievement, place: Place | null): AchievementView {
    return {
      placeId: achievement.placeId,
      placeName: place?.name ?? "",
      title: achievement.title,
      art: stampArtFor(place ?? { name: "" }),
      at: achievement.at,
    };
  }

  function placeView(place: Place, visited: boolean): PlaceView {
    return { ...place, achievement: placeTitle(place), stampArt: stampArtFor(place), visited };
  }

  function brief(player: Player): PlayerBrief {
    return {
      id: player.id,
      name: player.name,
      look: player.look,
      tone: player.tone,
      item: player.item,
      squadId: player.squadId,
    };
  }

  function meView(player: Player): MeView {
    const places = listPlaces(db);
    const placeById = new Map(places.map((place) => [place.id, place]));
    const visits = listVisits(db, player.id);
    const achievements = listAchievements(db, player.id);
    const questById = new Map(QUEST_DEFS.map((def) => [def.id, def]));

    return {
      ...brief(player),
      titlePlaceId: player.titlePlaceId,
      title: equippedTitle(player.titlePlaceId, achievements),
      currentPlaceId: player.currentPlaceId,
      demo: player.demo,
      createdAt: player.createdAt,
      summary: getSummary({
        playerId: player.id,
        visits,
        stories: listStoriesByAuthor(db, player.id),
        owners: listOwners(db),
        achievements,
      }),
      preferences: getProfilePreferences(visits, places),
      todayVisits: visits
        .filter((visit) => visit.day === localDay(Date.now()))
        .map((visit) => ({
          placeId: visit.placeId,
          placeName: placeById.get(visit.placeId)?.name ?? visit.placeId,
          at: visit.at,
        })),
      achievements: achievements.map((achievement) => achievementView(achievement, placeById.get(achievement.placeId) ?? null)),
      questStamps: listClaimed(db, player.id).map((claim) => {
        const def = questById.get(claim.questId);
        return { questId: claim.questId, name: def?.name ?? claim.questId, art: def?.art ?? "ribbon", at: claim.at };
      }),
      specialStamps: listSpecialStamps(db, player.id),
      myStories: listStoriesByAuthor(db, player.id)
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12)
        .map((story) => ({
          id: story.id,
          title: story.title,
          placeId: story.placeId,
          placeName: placeById.get(story.placeId)?.name ?? story.placeId,
          likes: story.likes,
          createdAt: story.createdAt,
        })),
      titleOptions: [
        { id: "", title: DEFAULT_TITLE },
        ...achievements.map((achievement) => ({ id: achievement.placeId, title: achievement.title })),
      ],
    };
  }

  function sessionView(player: Player): SessionView {
    return { player: meView(player), players: listDemoPlayers(db).map(brief), avatarOptions: AVATAR_OPTIONS };
  }

  /* ---------- 写入辅助 ---------- */

  function createPlayer(playerId: string): Player {
    const avatar = avatarFor(playerId);
    const player: Player = {
      id: playerId,
      name: defaultName(playerId),
      look: avatar.look,
      tone: avatar.tone,
      item: avatar.item,
      squadId: null,
      titlePlaceId: "",
      currentPlaceId: findPlaceByName(db, "启明楼")?.id ?? null,
      demo: false,
      createdAt: nowIso(),
    };
    insertPlayer(db, player);
    return player;
  }

  /** 成为占领者时解锁这个地点的成就；不该发就返回 null */
  function awardIfDue(place: Place, previousOwner: Story | null, owner: Story | null, playerId: string): AchievementView | null {
    const hasBadge = hasAchievement(db, playerId, place.id);
    if (!shouldAwardAchievement({ owner, previousOwner, playerId, hasBadge })) return null;
    const achievement: Achievement = { placeId: place.id, title: placeTitle(place), at: nowIso() };
    insertAchievement(db, playerId, achievement);
    return achievementView(achievement, place);
  }

  /** 用一次事件推进委托，返回推进之后全部委托的视图 */
  function advance(event: QuestStepType, placeId: string, playerId: string): QuestView[] {
    const quests = resolvedQuests();
    const result = advanceQuests(listProgress(db, playerId), quests, event, placeId);
    for (const questId of result.advanced) {
      saveProgress(db, playerId, questId, result.progress[questId] as number, nowIso());
    }
    return quests.map((quest) => questView(quest, result.progress[quest.def.id]));
  }

  function newStoryId(): string {
    let id = "";
    do {
      id = `story-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
    } while (getStory(db, id));
    return id;
  }

  function requireLook(value: string): AvatarLook {
    if (!isAvatarLook(value)) throw new GameError(ErrorCode.AVATAR_INVALID, "头像造型无效");
    return value;
  }

  function requireTone(value: string): AvatarTone {
    if (!isAvatarTone(value)) throw new GameError(ErrorCode.AVATAR_INVALID, "头像肤色无效");
    return value;
  }

  function requireItem(value: string): AvatarItem {
    if (!isAvatarItem(value)) throw new GameError(ErrorCode.AVATAR_INVALID, "头像道具无效");
    return value;
  }

  /* ---------- 对外能力 ---------- */

  /** 拿到这个 id 的玩家，没有就按 id 确定性建一个（头像永远同一套） */
  function ensurePlayer(playerId: string): Player {
    if (!isValidPlayerId(playerId)) {
      throw new GameError(ErrorCode.VALIDATION_ERROR, "玩家 id 只能由字母、数字、下划线、连字符组成");
    }
    const existing = getPlayer(db, playerId);
    if (existing) return existing;
    return withTransaction(db, () => getPlayer(db, playerId) ?? createPlayer(playerId));
  }

  function session(playerId: string): SessionView {
    return sessionView(requirePlayer(playerId));
  }

  /**
   * 切换或创建身份。playerId 省略时建一个游客。
   * 切换身份会清掉在场记录（原型里「当前所在地点」是会话内的事实），新身份要重新到访确认。
   */
  function switchSession(playerId: string | null, fromPlayerId?: string | null): SessionView & { created: boolean } {
    return withTransaction(db, () => {
      const targetId = playerId ?? `guest-${randomUUID().slice(0, 8)}`;
      const created = !getPlayer(db, targetId);
      const player = ensurePlayer(targetId);
      if (fromPlayerId && fromPlayerId !== targetId && getPlayer(db, fromPlayerId)) {
        updateCurrentPlace(db, fromPlayerId, null);
      }
      updateCurrentPlace(db, player.id, null);
      return { ...sessionView(player), created };
    });
  }

  /** 建一个小队，并把创建者直接放进队里 */
  function createSquad(playerId: string, name: string): { squad: { id: string; name: string; motto: string }; me: MeView } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const clean = name.trim().replace(/\s+/g, " ");
      if (clean.length < 2) throw new GameError(ErrorCode.VALIDATION_ERROR, "小队名至少 2 个字", 400);
      if (clean.length > 20) throw new GameError(ErrorCode.VALIDATION_ERROR, "小队名最多 20 个字", 400);
      if (listSquads(db).some((squad) => squad.name === clean)) {
        throw new GameError(ErrorCode.SQUAD_EXISTS, "已经有同名的小队了", 409);
      }
      const id = `squad-${newStoryId().slice(0, 6)}`;
      const squad = insertSquad(db, { id, name: clean, motto: "刚开张，先走两条路" });
      updatePlayerSquad(db, playerId, squad.id);
      return { squad, me: meView(requirePlayer(playerId)) };
    });
  }

  function updateMe(playerId: string, patch: UpdateMeInput): { me: MeView } {
    return withTransaction(db, () => {
      const player = requirePlayer(playerId);
      updatePlayerProfile(db, playerId, {
        name: patch.name === undefined ? player.name : normalizeName(patch.name),
        look: patch.look === undefined ? player.look : requireLook(patch.look),
        tone: patch.tone === undefined ? player.tone : requireTone(patch.tone),
        item: patch.item === undefined ? player.item : requireItem(patch.item),
      });

      if (patch.squadId !== undefined) {
        const squadId = patch.squadId ? patch.squadId : null;
        if (squadId && !getSquad(db, squadId)) {
          throw new GameError(ErrorCode.SQUAD_NOT_FOUND, "找不到这个小队", 404);
        }
        updatePlayerSquad(db, playerId, squadId);
      }

      if (patch.title !== undefined) {
        updatePlayerTitle(db, playerId, equipTitle(patch.title, listAchievements(db, playerId)));
      }

      return { me: meView(requirePlayer(playerId)) };
    });
  }

  /** 到访：同地点同一天只记一次；每次到访都会把「当前所在地点」更新成这里 */
  /** 到访：同地点同一天只记一次；每次到访都会把「当前所在地点」更新成这里。
   *  带设备定位时，服务端算一次到地点的距离，够近才记为「人在现场」 */
  function visit(
    playerId: string,
    input: { placeId: string; kind?: string; specialStamp?: WeatherStamp | null; geo?: GeoFix | null },
  ): {
    visit: Visit;
    created: boolean;
    special: (WeatherStamp & { fresh: boolean }) | null;
    geo: OnsiteVerdict | null;
    me: MeView;
    quests: QuestView[];
  } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const place = requirePlace(input.placeId);
      // 现场核验通过就把到达方式记成 onsite；否则沿用调用方给的，缺省为 demo
      const geo = input.geo ? judgeOnsite(place, input.geo) : null;
      const kind = geo?.onsite ? "onsite" : normalizeVisitKind(input.kind);
      const planned = planVisit(listVisitsAtPlace(db, playerId, place.id), place.id, nowIso(), kind);
      if (planned.created) insertVisit(db, playerId, planned.visit, geo);
      else if (geo?.onsite) markVisitOnsite(db, playerId, place.id, planned.visit.day, geo);
      let special: (WeatherStamp & { fresh: boolean }) | null = null;
      if (planned.created && input.specialStamp) {
        const day = localDay(planned.visit.at);
        const fresh = insertSpecialStamp(db, playerId, input.specialStamp, day, planned.visit.at);
        special = { ...input.specialStamp, fresh };
      }
      updateCurrentPlace(db, playerId, place.id);
      const quests = advance("visit", place.id, playerId);
      return { visit: planned.visit, created: planned.created, special, geo, me: meView(requirePlayer(playerId)), quests };
    });
  }

  /** 发布故事：必须人在这个地点 */
  function publishStory(
    playerId: string,
    input: { placeId: string; title: string; body: string; image?: string },
  ): OwnerChangeView & { story: StoryView; achievement: AchievementView | null; me: MeView; quests: QuestView[] } {
    return withTransaction(db, () => {
      const player = requirePlayer(playerId);
      const place = getPlace(db, input.placeId);
      if (!place) throw new GameError(ErrorCode.PLACE_NOT_FOUND, "请选择有效地点", 404);
      assertAtPlace(player.currentPlaceId, place.id);
      const draft = validateStoryDraft(input);

      const story: Story = {
        id: newStoryId(),
        placeId: place.id,
        authorId: player.id,
        author: player.name,
        title: draft.title,
        body: draft.body,
        image: draft.image,
        likes: 0,
        createdAt: nowIso(),
      };
      insertStory(db, story);

      const change = refreshOwner(db, place.id);
      const achievement = awardIfDue(place, change.previousOwner, change.owner, player.id);
      const quests = advance("publish", place.id, player.id);

      return {
        story: storyView(story, false),
        previousOwner: ownerView(change.previousOwner),
        owner: ownerView(change.owner),
        achievement,
        me: meView(requirePlayer(playerId)),
        quests,
      };
    });
  }

  /** 点赞 / 取消点赞，点赞变化后重算占领者 */
  function toggleStoryLike(
    playerId: string,
    storyId: string,
  ): OwnerChangeView & { story: StoryView; liked: boolean; achievement: AchievementView | null; me: MeView } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const story = getStory(db, storyId);
      if (!story) throw new GameError(ErrorCode.STORY_NOT_FOUND, "找不到这个故事", 404);
      const place = requirePlace(story.placeId);

      const liked = hasLike(db, storyId, playerId);
      toggleLike({ likes: story.likes, liked });
      if (liked) removeLike(db, storyId, playerId);
      else addLike(db, storyId, playerId, nowIso());

      const updated = getStory(db, storyId) ?? story;
      const change = refreshOwner(db, place.id);
      const achievement = awardIfDue(place, change.previousOwner, change.owner, playerId);

      return {
        story: storyView(updated, !liked),
        liked: !liked,
        previousOwner: ownerView(change.previousOwner),
        owner: ownerView(change.owner),
        achievement,
        me: meView(requirePlayer(playerId)),
      };
    });
  }

  function acceptQuestFor(playerId: string, questId: string): { quest: QuestView; me: MeView; quests: QuestView[] } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const quest = findQuest(resolvedQuests(), questId);
      const progress = acceptQuest(getProgress(db, playerId, questId), quest.steps.length);
      saveProgress(db, playerId, questId, progress, nowIso());
      return { quest: questView(quest, progress), me: meView(requirePlayer(playerId)), quests: questViews(playerId) };
    });
  }

  /** 猜地点：猜中才推进，猜错只给提示，不算失败 */
  function answerQuest(
    playerId: string,
    questId: string,
    guess: string,
  ): { correct: boolean; hint: string; quest: QuestView; me: MeView; quests: QuestView[] } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const quest = findQuest(resolvedQuests(), questId);
      const progress = getProgress(db, playerId, questId);
      // 猜的可以是地点 id，也可以是选项上显示的地点名；不在选项里的一律按猜错处理
      const option = quest.guessOptions.find((item) => item.id === guess || item.name === guess);
      const result = answerGuess(quest, progress, option ? option.id : guess);
      const next = result.progress[quest.def.id] as QuestProgress | undefined;
      if (result.correct && typeof next === "number") saveProgress(db, playerId, questId, next, nowIso());

      return {
        correct: result.correct,
        hint: result.correct ? correctHint(quest) : (quest.def.wrongHint ?? "再猜猜看。"),
        quest: questView(quest, next),
        me: meView(requirePlayer(playerId)),
        quests: questViews(playerId),
      };
    });
  }

  function claimQuestFor(
    playerId: string,
    questId: string,
  ): { quest: QuestView; stamp: QuestStamp; hint: string; me: MeView; quests: QuestView[] } {
    return withTransaction(db, () => {
      requirePlayer(playerId);
      const quest = findQuest(resolvedQuests(), questId);
      claimQuest(getProgress(db, playerId, questId), quest.steps.length);
      const at = nowIso();
      markClaimed(db, playerId, questId, at);
      return {
        quest: questView(quest, "claimed"),
        stamp: { questId, name: quest.def.name, art: quest.def.art, at },
        hint: CLAIM_HINT,
        me: meView(requirePlayer(playerId)),
        quests: questViews(playerId),
      };
    });
  }

  function placeDetail(playerId: string, placeId: string): PlaceDetail {
    requirePlayer(playerId);
    const place = requirePlace(placeId);
    const stories = sortStories(listStoriesByPlace(db, placeId));
    const liked = listLikedStoryIds(db, playerId, placeId);
    const visits = listVisitsAtPlace(db, playerId, placeId);
    const achievement = listAchievements(db, playerId).find((item) => item.placeId === placeId) ?? null;

    return {
      place: {
        ...placeView(place, visits.length > 0),
        visitCount: countVisitsByPlace(db).get(placeId) ?? 0,
        storyCount: stories.length,
      },
      stories: stories.map((story) => storyView(story, liked.has(story.id))),
      owner: ownerView(currentOwner(placeId)),
      visit: visits[0] ?? null,
      visits,
      achievement: achievement ? achievementView(achievement, place) : null,
      quests: questLinksAtPlace(resolvedQuests(), listProgress(db, playerId), placeId),
    };
  }

  /** 首屏需要的全部数据 */
  /** 小队今日定向越野：同队同一天同一条路线，进度按今天的到访算 */
  function squadActivity(playerId: string): SquadActivityView | null {
    const player = requirePlayer(playerId);
    if (!player.squadId) return null;
    const squad = getSquad(db, player.squadId);
    if (!squad) return null;
    const allPlaces = listPlaces(db);
    const day = localDay(nowIso());
    const picked = pickCheckpoints(
      allPlaces.map((place) => ({ id: place.id, name: place.name, tier: place.tier, x: place.x, y: place.y })),
      `${squad.id}:${day}`,
      3,
    );
    const today = visitsOnDay(db, day);
    const byId = new Map(listPlayers(db).map((item) => [item.id, brief(item)]));
    const checkpoints = picked.map((place) => ({
      placeId: place.id,
      name: place.name,
      x: place.x,
      y: place.y,
      members: [] as PlayerBrief[],
    }));
    // 每个点标出今天到过的人
    for (const checkpoint of checkpoints) {
      checkpoint.members = [];
      for (const [id, places] of today) {
        if (!places.has(checkpoint.placeId)) continue;
        const member = byId.get(id);
        if (member) checkpoint.members.push(member);
      }
    }
    const mine = today.get(playerId) ?? new Set<string>();
    const done = checkpoints.filter((checkpoint) => mine.has(checkpoint.placeId)).length;
    return {
      squad: { id: squad.id, name: squad.name, motto: squad.motto },
      day,
      checkpoints,
      done,
      total: checkpoints.length,
      mineId: playerId,
    };
  }

  function bootstrap(playerId: string): Bootstrap {
    const player = requirePlayer(playerId);
    const places = listPlaces(db);
    const visited = new Set(listVisits(db, playerId).map((visit) => visit.placeId));
    const storyCounts = countStoriesByPlace(db);
    const liked = listLikedStoryIds(db, playerId);
    const owners = new Map(listOwners(db).map((owner) => [owner.placeId, owner]));
    const members = listSquadMembers(db);

    const myStoriesByPlace = new Map<string, StoryView[]>();
    for (const story of listStoriesByAuthor(db, playerId)) {
      const bucket = myStoriesByPlace.get(story.placeId) ?? [];
      bucket.push(storyView(story, liked.has(story.id)));
      myStoriesByPlace.set(story.placeId, bucket);
    }

    const storiesByPlace: StoriesByPlace = {};
    const topStories = topStoryByPlace(db);
    for (const place of places) {
      const owner = owners.get(place.id);
      const top = topStories.get(place.id) ?? null;
      storiesByPlace[place.id] = {
        count: storyCounts.get(place.id) ?? 0,
        mine: myStoriesByPlace.get(place.id) ?? [],
        ownerId: owner?.authorId ?? null,
        ownerName: owner?.author ?? null,
        ownerLikes: owner?.likes ?? 0,
        topStory: top ? { ...top, liked: liked.has(top.id) } : null,
      };
    }

    const letters = listLetters(db);
    const byPlace: Record<string, number> = {};
    for (const letter of letters) byPlace[letter.placeId] = (byPlace[letter.placeId] ?? 0) + 1;

    // 同行推荐：和我去过同一个地方最多的人；同小队的加一点权重，但主要还是看足迹重叠
    const visitedAll = visitedByPlayer(db);
    const myPlaces = visitedAll.get(playerId) ?? new Set<string>();
    const squadById = new Map(listSquads(db).map((squad) => [squad.id, squad.name]));
    const people: PeopleView[] = listPlayers(db)
      .filter((other) => other.id !== playerId)
      .map((other) => {
        const theirs = visitedAll.get(other.id) ?? new Set<string>();
        const shared = [...theirs].filter((placeId) => myPlaces.has(placeId));
        return {
          id: other.id,
          name: other.name,
          look: other.look,
          tone: other.tone,
          item: other.item,
          squadName: other.squadId ? (squadById.get(other.squadId) ?? null) : null,
          shared: shared.length + (other.squadId && other.squadId === player.squadId ? 1 : 0),
          sharedPlaces: shared
            .map((placeId) => places.find((place) => place.id === placeId)?.name ?? "")
            .filter(Boolean)
            .slice(0, 3),
        };
      })
      .filter((person) => person.shared > 0)
      .sort((a, b) => b.shared - a.shared)
      .slice(0, 6);

    return {
      places: places.map((place) => placeView(place, visited.has(place.id))),
      meta: readMapMeta(),
      me: meView(player),
      quests: questViews(playerId),
      squads: listSquads(db).map((squad) => ({ ...squad, members: members.get(squad.id) ?? [] })),
      people,
      storiesByPlace,
      squadActivity: squadActivity(playerId),
      notices: listLikesOnMyStories(db, playerId, new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()).map(
        (notice) => ({
          id: `${notice.storyId}:${notice.at}`,
          text: `${notice.likerName} 喜欢了你在${notice.placeName}写的故事「${notice.title}」`,
          at: notice.at,
          placeId: notice.placeId,
        }),
      ),
      mail: { letters, byPlace, total: letters.length },
    };
  }

  return {
    ensurePlayer,
    session,
    switchSession,
    createSquad,
    updateMe,
    visit,
    publishStory,
    toggleStoryLike,
    acceptQuest: acceptQuestFor,
    answerQuest,
    claimQuest: claimQuestFor,
    placeDetail,
    bootstrap,
  };
}

/** 运行时用的服务实例：数据库连接是进程内单例 */
export function getGameService(): GameService {
  const { db } = getGameDatabase();
  return createGameService(db);
}
