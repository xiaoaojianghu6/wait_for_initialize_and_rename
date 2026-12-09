/**
 * 信息卡：发布人是谁。
 *
 * 平台拿不到对方联系方式（GET /v1/me 极简），所以联系方式只能用户自己填，
 * 并且只在对接成功后互相公开。
 *
 * 自我介绍是一段自由排版的文字（story）：想写几段、写什么由本人决定，
 * 空行就是分段。界面不替它分小标题，也不做引导式表单。
 * 这段文字参与语义匹配，其余字段只展示。
 */

export type Profile = {
  id: string;
  name: string;
  grade: string;
  gender: string;
  major: string;
  /** 自我介绍：自由排版，空行就是分段，参与语义匹配 */
  story: string;
  tags: string[];
  /** 头像图片路径（/avatars/…），没有就用名字首字 */
  avatar: string | null;
  /** 背景墙图片路径（/covers/…），没有就不显示 */
  cover: string | null;
  /** 联系方式。只有本人和对接到的人能看 */
  contact: string;
  createdAt: string;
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
const MAX_STORY = 800;
const MAX_CONTACT = 60;

/** 图片只允许本仓库 public 下的静态文件，不接受外链 */
const IMAGE_PATH = /^\/(avatars|covers)\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/;

export function isImagePath(value: unknown): value is string {
  return typeof value === "string" && IMAGE_PATH.test(value);
}

export function validateProfile(input: Partial<Profile>): string | null {
  if (!input.name?.trim()) return "请填姓名或昵称";
  if (input.name.length > MAX_NAME) return `姓名不超过 ${MAX_NAME} 字`;
  if (!input.contact?.trim()) return "请填联系方式，只有对接成功后对方才能看到";
  if (input.contact.length > MAX_CONTACT) return `联系方式不超过 ${MAX_CONTACT} 字`;
  if (input.story && input.story.length > MAX_STORY) return `自我介绍不超过 ${MAX_STORY} 字`;
  if (input.tags && input.tags.some((t) => !TAGS.includes(t))) return "兴趣标签不在词表里";
  for (const value of [input.avatar, input.cover]) {
    if (value != null && !isImagePath(value)) return "图片只能是站内已备好的头像或背景墙";
  }
  return null;
}

/** 自我介绍文字：语义匹配用它，界面也直接放它。旧数据没有 story，按空处理 */
export function storyText(profile: Profile | PublicProfile): string {
  return (profile.story ?? "").trim();
}

/** 分段：空行分段，段内单换行保留 */
export function storyParagraphs(profile: Profile | PublicProfile): string[] {
  return storyText(profile)
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

export function publicProfile(p: Profile): PublicProfile {
  const { contact: _contact, ...rest } = p;
  void _contact;
  return rest;
}
