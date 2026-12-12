/**
 * 玩家身份：昵称、头像三参数、id 规则。
 *
 * 头像的选项和默认值照原型 model.js 的 avatarOptions / defaultLook；
 * 首次创建玩家时按 id 哈希确定性地选一套，保证同一个 id 永远是同一张脸。
 */

import { ErrorCode, GameError } from "./errors";
import type { Avatar, AvatarItem, AvatarLook, AvatarTone } from "./types";

export const AVATAR_OPTIONS = {
  look: { ginkgo: "林间采集员", runner: "夜跑搭子", lens: "湖畔摄影师", maker: "工坊发明家" },
  tone: { peach: "浅桃色", honey: "蜜棕色", umber: "深棕色" },
  item: { none: "空手", book: "借阅书", camera: "胶片机", leaf: "校园落叶" },
} as const;

export const AVATAR_LOOKS = Object.keys(AVATAR_OPTIONS.look) as AvatarLook[];
export const AVATAR_TONES = Object.keys(AVATAR_OPTIONS.tone) as AvatarTone[];
export const AVATAR_ITEMS = Object.keys(AVATAR_OPTIONS.item) as AvatarItem[];

export const DEFAULT_AVATAR: Avatar = { look: "ginkgo", tone: "peach", item: "book" };

export const NAME_MAX = 16;

/** 玩家 id：字母或数字开头，后面可以跟字母、数字、下划线、连字符（照原型的 validId） */
export const PLAYER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,119}$/i;

/** 默认身份：没有会话 cookie 时回落到这个演示玩家 */
export const DEFAULT_PLAYER_ID = "me";

export function isValidPlayerId(value: unknown): value is string {
  return typeof value === "string" && PLAYER_ID_PATTERN.test(value);
}

export function isAvatarLook(value: unknown): value is AvatarLook {
  return typeof value === "string" && (AVATAR_LOOKS as string[]).includes(value);
}

export function isAvatarTone(value: unknown): value is AvatarTone {
  return typeof value === "string" && (AVATAR_TONES as string[]).includes(value);
}

export function isAvatarItem(value: unknown): value is AvatarItem {
  return typeof value === "string" && (AVATAR_ITEMS as string[]).includes(value);
}

/** 昵称：去掉首尾空白后 1–16 字 */
export function normalizeName(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > NAME_MAX) {
    throw new GameError(ErrorCode.NAME_INVALID, `昵称需为 1–${NAME_MAX} 字`);
  }
  return text;
}

/** 新玩家的默认昵称 */
export function defaultName(playerId: string): string {
  return `同学 ${playerId.slice(0, 4).toUpperCase()}`;
}

/** 照原型的 setAvatarLook：每一项非法就单独回落到默认值 */
export function normalizeAvatar(choice: unknown): Avatar {
  const input = (choice && typeof choice === "object" ? choice : {}) as Partial<Record<keyof Avatar, unknown>>;
  return {
    look: isAvatarLook(input.look) ? input.look : DEFAULT_AVATAR.look,
    tone: isAvatarTone(input.tone) ? input.tone : DEFAULT_AVATAR.tone,
    item: isAvatarItem(input.item) ? input.item : DEFAULT_AVATAR.item,
  };
}

/** FNV-1a 32 位哈希：领域层不依赖 node:crypto，浏览器里也能算 */
function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 按 id 确定性选一套头像：三个参数各取哈希的不同字节 */
export function avatarFor(playerId: string): Avatar {
  const h = hashText(playerId);
  return {
    look: AVATAR_LOOKS[h % AVATAR_LOOKS.length],
    tone: AVATAR_TONES[(h >>> 8) % AVATAR_TONES.length],
    item: AVATAR_ITEMS[(h >>> 16) % AVATAR_ITEMS.length],
  };
}

/** 给种子和演示用的稳定哈希（0 到 modulo-1） */
export function stablePick(text: string, modulo: number): number {
  return hashText(text) % modulo;
}
