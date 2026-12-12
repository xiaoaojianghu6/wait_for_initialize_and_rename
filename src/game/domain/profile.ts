/**
 * 手账规则：统计、偏好、称号。
 *
 * 照原型 model.js 的 getSummary / getProfilePreferences / getEquippedTitle / equipTitle。
 */

import { ErrorCode, GameError } from "./errors";
import type { Achievement } from "./types";

export const DEFAULT_TITLE = "校园探索者";

export type ProfileSummary = {
  /** 去重后的到访地点数 */
  visitedCount: number;
  /** 我发布的故事数 */
  storyCount: number;
  /** 我正在占领的地点数 */
  ownedCount: number;
  /** 已解锁的成就数 */
  achievementCount: number;
};

export function getSummary(input: {
  playerId: string;
  visits: readonly { placeId: string }[];
  stories: readonly { authorId: string }[];
  /** 当前所有地点的占领者 */
  owners: readonly { authorId: string }[];
  achievements: readonly unknown[];
}): ProfileSummary {
  const { playerId } = input;
  return {
    visitedCount: new Set(input.visits.map((visit) => visit.placeId)).size,
    storyCount: input.stories.filter((story) => story.authorId === playerId).length,
    ownedCount: input.owners.filter((owner) => owner.authorId === playerId).length,
    achievementCount: input.achievements.length,
  };
}

export type PreferenceCategory = { category: string; count: number };
export type PreferencePlace = { id: string; name: string; count: number };

export type ProfilePreferences = {
  totalVisits: number;
  /** 所有类别按到访次数从多到少，次数为 0 的类别也在里面 */
  categories: PreferenceCategory[];
  topCategories: string[];
  topPlaces: PreferencePlace[];
};

/**
 * 偏好：按到访记录统计每个地点、每个类别去了多少次。
 * 类别顺序按次数降序（同分保持地点表原有顺序），首位次数大于 0 的类别都算偏好类别；
 * 去过次数最多的地点都算偏好地点。
 */
export function getProfilePreferences(
  visits: readonly { placeId: string }[],
  places: readonly { id: string; name: string; category: string }[],
): ProfilePreferences {
  const byPlace = new Map<string, number>();
  for (const visit of visits) {
    byPlace.set(visit.placeId, (byPlace.get(visit.placeId) ?? 0) + 1);
  }

  const byCategory = new Map<string, number>();
  for (const place of places) {
    const count = byPlace.get(place.id) ?? 0;
    byCategory.set(place.category, (byCategory.get(place.category) ?? 0) + count);
  }

  const categories = [...byCategory]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);
  const topCount = categories.length > 0 ? categories[0].count : 0;
  const topCategories = topCount > 0 ? categories.filter((item) => item.count === topCount).map((item) => item.category) : [];

  const highestPlaceCount = Math.max(0, ...byPlace.values());
  const topPlaces = places
    .filter((place) => (byPlace.get(place.id) ?? 0) === highestPlaceCount && highestPlaceCount > 0)
    .map((place) => ({ id: place.id, name: place.name, count: highestPlaceCount }));

  return { totalVisits: visits.length, categories, topCategories, topPlaces };
}

/** 佩戴中的称号：对应成就已解锁就显示它，否则是默认称号 */
export function equippedTitle(titlePlaceId: string, achievements: readonly Achievement[]): string {
  const badge = achievements.find((item) => item.placeId === titlePlaceId);
  return badge ? badge.title : DEFAULT_TITLE;
}

/**
 * 选择要佩戴的称号：空串表示默认称号，其余必须是已解锁成就的地点 id 或称号原文。
 * 返回要写入的地点 id。
 */
export function equipTitle(choice: unknown, achievements: readonly Achievement[]): string {
  const text = typeof choice === "string" ? choice.trim() : "";
  if (!text) return "";
  const badge =
    achievements.find((item) => item.placeId === text) ?? achievements.find((item) => item.title === text);
  if (!badge) {
    throw new GameError(ErrorCode.TITLE_LOCKED, "先解锁该地点成就，才能佩戴这个称号。", 409);
  }
  return badge.placeId;
}
