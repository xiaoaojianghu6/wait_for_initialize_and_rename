/**
 * 信息卡：发布人是谁。
 *
 * 平台拿不到对方联系方式（GET /v1/me 极简），所以联系方式只能用户自己填，
 * 并且只在对接成功后互相公开。
 *
 * 自我介绍分两层：一句话介绍（intro）和分项介绍（about）。分项是可选的，
 * 每个人写哪几项、怎么写都不一样——背景、在做什么、硬件、软件、爱好、想找。
 * 所有自我介绍文字都参与语义匹配，其余字段只展示。
 */

export type AboutKey = "background" | "lab" | "hardware" | "software" | "hobbies" | "lookingFor";

export const ABOUT_FIELDS: { key: AboutKey; label: string; hint: string }[] = [
  { key: "background", label: "背景", hint: "哪里人、转过专业、交换过、做过什么" },
  { key: "lab", label: "在做什么", hint: "实验室方向、在做的项目或课题" },
  { key: "hardware", label: "硬件", hint: "相机、打印机、球拍、乐器这类能借的" },
  { key: "software", label: "软件", hint: "常用的工具、语言、技能" },
  { key: "hobbies", label: "爱好", hint: "平时玩什么" },
  { key: "lookingFor", label: "想找", hint: "想找什么样的搭子" },
];

export type Profile = {
  id: string;
  name: string;
  grade: string;
  gender: string;
  major: string;
  /** 一句话介绍，参与语义匹配 */
  intro: string;
  /** 分项介绍：没写的项不出现 */
  about: Partial<Record<AboutKey, string>>;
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
const MAX_INTRO = 300;
const MAX_ABOUT = 120;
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
  if (input.intro && input.intro.length > MAX_INTRO) return `一句话介绍不超过 ${MAX_INTRO} 字`;
  if (input.tags && input.tags.some((t) => !TAGS.includes(t))) return "兴趣标签不在词表里";
  for (const [key, value] of Object.entries(input.about ?? {})) {
    if (!ABOUT_FIELDS.some((field) => field.key === key)) return `没有「${key}」这个介绍项`;
    if (value && value.length > MAX_ABOUT) return `「${key}」不超过 ${MAX_ABOUT} 字`;
  }
  for (const value of [input.avatar, input.cover]) {
    if (value != null && !isImagePath(value)) return "图片只能是站内已备好的头像或背景墙";
  }
  return null;
}

/** 信息卡上所有自我介绍文字拼在一起：语义匹配和展示都用它。旧数据可能没有 about，按空处理 */
export function aboutText(profile: Profile | PublicProfile): string {
  return [profile.intro, ...ABOUT_FIELDS.map((field) => profile.about?.[field.key] ?? "")]
    .filter(Boolean)
    .join(" ");
}

/** 已经写了内容的介绍项，按 ABOUT_FIELDS 的顺序 */
export function aboutEntries(profile: Profile | PublicProfile): { key: AboutKey; label: string; text: string }[] {
  return ABOUT_FIELDS.filter((field) => profile.about?.[field.key]).map((field) => ({
    key: field.key,
    label: field.label,
    text: profile.about?.[field.key] as string,
  }));
}

export function publicProfile(p: Profile): PublicProfile {
  const { contact: _contact, ...rest } = p;
  void _contact;
  return rest;
}
