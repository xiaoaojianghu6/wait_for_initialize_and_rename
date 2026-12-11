/**
 * 故事规则：字数、图片格式、在场校验、点赞、占领者、成就。
 *
 * 全部照原型 model.js 搬过来，保持纯函数：输入数据，输出数据或抛 GameError。
 */

import { ErrorCode, GameError } from "./errors";

export const STORY_TITLE_MAX = 32;
export const STORY_BODY_MAX = 500;

/** 图片只接受 http(s)、blob、data:image 三种来源（照原型的 validImage） */
const IMAGE_PATTERNS = [
  /^https?:\/\/[^\s<>"']+$/i,
  /^blob:https?:\/\/[^\s<>"']+$/i,
  /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+={0,2}$/i,
];

export function validImage(value: unknown): boolean {
  return typeof value === "string" && (value === "" || IMAGE_PATTERNS.some((pattern) => pattern.test(value)));
}

/** 必填文本：去掉首尾空白后 1–max 字，否则抛「XX需为 1–max 字」 */
export function requiredText(value: unknown, max: number, label: string, code: (typeof ErrorCode)[keyof typeof ErrorCode]): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max) {
    throw new GameError(code, `${label}需为 1–${max} 字`);
  }
  return text;
}

export type StoryDraft = { title: string; body: string; image: string };

/** 校验并规整一篇故事的草稿：标题 1–32 字，正文 1–500 字，图片格式合法 */
export function validateStoryDraft(input: { title?: unknown; body?: unknown; image?: unknown }): StoryDraft {
  const title = requiredText(input.title, STORY_TITLE_MAX, "标题", ErrorCode.STORY_TITLE_INVALID);
  const body = requiredText(input.body, STORY_BODY_MAX, "正文", ErrorCode.STORY_BODY_INVALID);
  const image = typeof input.image === "string" ? input.image : "";
  if (!validImage(image)) {
    throw new GameError(ErrorCode.STORY_IMAGE_INVALID, "图片格式无效，请使用 PNG、JPEG、GIF 或 WebP");
  }
  return { title, body, image };
}

/** 发故事前必须人在这个地点：当前所在地点和目标地点不一致就拒绝 */
export function assertAtPlace(currentPlaceId: string | null, placeId: string): void {
  if (currentPlaceId !== placeId) {
    throw new GameError(ErrorCode.NOT_AT_PLACE, "请先到达这个地点，再发布故事", 409);
  }
}

/** 故事排序：点赞多的在前，同分保持原有先后（照原型的稳定排序） */
export function sortStories<T extends { likes: number }>(stories: readonly T[]): T[] {
  return stories
    .map((story, index) => ({ story, index }))
    .sort((a, b) => b.story.likes - a.story.likes || a.index - b.index)
    .map((entry) => entry.story);
}

/**
 * 占领者 = 该地点点赞最高的故事作者（照原型的 resolveOwner）。
 *
 * - 没有任何故事有点赞时没有占领者；
 * - 现任和第一名同分时现任守擂成功，所以挑战者必须超过而不是追平；
 * - 现任的故事点赞掉到 0 就不再算现任。
 */
export function resolveOwner<T extends { id: string; likes: number }>(
  stories: readonly T[],
  incumbentId: string | null,
): T | null {
  const best = sortStories(stories)[0];
  if (!best || best.likes <= 0) return null;
  const incumbent = incumbentId ? (stories.find((story) => story.id === incumbentId && story.likes > 0) ?? null) : null;
  return incumbent && incumbent.likes === best.likes ? incumbent : best;
}

/**
 * 成为占领者时解锁该地点的成就（照原型的 awardAchievement）。
 *
 * 四个条件同时满足才发：有了新占领者、占领者是我、我之前不是占领者、这个地点的徽章还没拿过。
 */
export function shouldAwardAchievement(input: {
  owner: { authorId: string } | null;
  previousOwner: { authorId: string } | null;
  playerId: string;
  hasBadge: boolean;
}): boolean {
  const { owner, previousOwner, playerId, hasBadge } = input;
  if (!owner || owner.authorId !== playerId) return false;
  if (previousOwner && previousOwner.authorId === playerId) return false;
  return !hasBadge;
}

/** 点赞 / 取消点赞：已赞则减一（不为负），未赞则加一 */
export function toggleLike(input: { likes: number; liked: boolean }): { likes: number; liked: boolean } {
  if (input.liked) return { likes: Math.max(0, input.likes - 1), liked: false };
  if (input.likes >= Number.MAX_SAFE_INTEGER) {
    throw new GameError(ErrorCode.LIKE_LIMIT, "点赞数量已达上限");
  }
  return { likes: input.likes + 1, liked: true };
}
