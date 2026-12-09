/**
 * 信息卡：发布人是谁。
 *
 * 平台拿不到对方联系方式（GET /v1/me 极简），所以联系方式只能用户自己填，
 * 并且只在对接成功后互相公开。自我介绍参与语义匹配，其余字段只展示。
 */

import type { Abilities } from "./strategy-types";

export type Profile = {
  id: string;
  name: string;
  grade: string;
  gender: string;
  major: string;
  /** 自我介绍，参与语义匹配 */
  intro: string;
  tags: string[];
  /** 联系方式。只有本人和对接到的人能看 */
  contact: string;
  createdAt: string;
  /** 可选：仅岗位/项目等有需要时补充；专业不用于推导能力。 */
  abilities?: Abilities;
};

/** 对外的信息卡：去掉联系方式 */
export type PublicProfile = Omit<Profile, "contact">;

export const GRADES = ["大一", "大二", "大三", "大四", "研究生", "其他"];

export const GENDERS = ["女", "男", "其他", "不填"];

export const TAGS = [
  "羽毛球",
  "篮球",
  "乒乓球",
  "跑步",
  "电影",
  "约饭",
  "自习",
  "志愿活动",
  "社团",
  "竞赛",
  "科研",
  "桌游",
  "音乐",
  "摄影",
];

const MAX_NAME = 20;
const MAX_INTRO = 300;
const MAX_CONTACT = 60;

export function validateProfile(input: Partial<Profile>): string | null {
  if (!input.name?.trim()) return "请填姓名或昵称";
  if (input.name.length > MAX_NAME) return `姓名不超过 ${MAX_NAME} 字`;
  if (!input.contact?.trim()) return "请填联系方式，只有对接成功后对方才能看到";
  if (input.contact.length > MAX_CONTACT) return `联系方式不超过 ${MAX_CONTACT} 字`;
  if (input.intro && input.intro.length > MAX_INTRO) return `自我介绍不超过 ${MAX_INTRO} 字`;
  if (input.tags && input.tags.some((t) => !TAGS.includes(t))) return "兴趣标签不在词表里";
  return null;
}

export function publicProfile(p: Profile): PublicProfile {
  const { contact: _contact, ...rest } = p;
  void _contact;
  return rest;
}
