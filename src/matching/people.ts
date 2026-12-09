/**
 * 认识人：不发条目，直接按信息卡推荐可能想认识的人。
 *
 * 和条目匹配是两件事：
 * - 条目匹配看时间和选项，硬拦多；这里看人本身，不拦，只排序。
 * - 推荐分只用三个信号：共同兴趣标签、自我介绍像不像、年级与专业差异。
 * 阈值 PEOPLE_MIN_SCORE 卡在「至少有一个共同兴趣，或者自我介绍明显像」，
 * 低于它的不推荐——宁缺勿滥，宁可说没有人也别硬凑。
 *
 * 已经标记认识、标记不想认识的人不再出现；信息卡是自己，也不出现。
 */

import type { Item } from "./item";
import { publicProfile, storyText, type Profile, type PublicProfile } from "./profile";
import type { Relation } from "./relation";

/** 低于这个分不推荐：一个共同兴趣标签是 10 分 */
export const PEOPLE_MIN_SCORE = 10;

export const PEOPLE_WEIGHT = {
  tag: 10,
  tagMax: 2,
  text: 40,
  sameGrade: 2,
  otherMajor: 2,
  sameArea: 4,
} as const;

export type PersonReason = {
  code: string;
  label: string;
  delta: number;
  detail: string;
};

export type PersonSuggestion = {
  profile: PublicProfile;
  score: number;
  reasons: PersonReason[];
};

export type PeopleInput = {
  viewer: Profile;
  profiles: Profile[];
  items: Item[];
  relations: Relation[];
  similarity: (a: string, b: string) => number | Promise<number>;
};

/** 已标记的人：认识 / 不想认识 / 撤销 */
export type HandledPerson = { profile: PublicProfile; state: Relation["state"] };

/** 这个人跟我在哪些区域有开放条目，用来判断「常在同一片活动」 */
function areaOf(profileId: string, items: Item[]): string | null {
  const mine = items.filter((item) => item.owner === profileId && item.state === "open" && item.area);
  return mine.length > 0 ? mine[0].area : null;
}

export async function suggestPeople(input: PeopleInput): Promise<PersonSuggestion[]> {
  const { viewer, profiles, items, relations, similarity } = input;
  const skip = new Set(relations.map((relation) => relation.targetId));
  const viewerStory = storyText(viewer);
  const viewerArea = areaOf(viewer.id, items);
  const out: PersonSuggestion[] = [];

  for (const other of profiles) {
    if (other.id === viewer.id || skip.has(other.id)) continue;

    const reasons: PersonReason[] = [];

    const shared = viewer.tags.filter((tag) => other.tags.includes(tag));
    if (shared.length > 0) {
      reasons.push({
        code: "P_TAG",
        label: "共同兴趣",
        delta: Math.min(shared.length, PEOPLE_WEIGHT.tagMax) * PEOPLE_WEIGHT.tag,
        detail: shared.join("、"),
      });
    }

    const otherStory = storyText(other);
    if (viewerStory && otherStory) {
      const raw = await similarity(viewerStory, otherStory);
      const sim = Math.max(0, Math.min(1, Number.isFinite(raw) ? raw : 0));
      if (sim > 0.05) {
        reasons.push({
          code: "P_TEXT",
          label: "经历有点像",
          delta: Math.round(sim * PEOPLE_WEIGHT.text),
          detail: `自我介绍相似度 ${sim.toFixed(2)}`,
        });
      }
    }

    if (viewer.grade && other.grade && viewer.grade === other.grade) {
      reasons.push({ code: "P_GRADE", label: "同年级", delta: PEOPLE_WEIGHT.sameGrade, detail: other.grade });
    }
    if (viewer.major && other.major && viewer.major !== other.major) {
      reasons.push({
        code: "P_MAJOR",
        label: "不同专业",
        delta: PEOPLE_WEIGHT.otherMajor,
        detail: `${viewer.major} 和 ${other.major}`,
      });
    }
    const otherArea = areaOf(other.id, items);
    if (viewerArea && otherArea && viewerArea === otherArea) {
      reasons.push({ code: "P_AREA", label: "常在同一片活动", delta: PEOPLE_WEIGHT.sameArea, detail: otherArea });
    }

    const score = reasons.reduce((sum, reason) => sum + reason.delta, 0);
    if (score < PEOPLE_MIN_SCORE) continue;
    out.push({ profile: publicProfile(other), score, reasons });
  }

  return out.sort((a, b) => (b.score - a.score) || (a.profile.id < b.profile.id ? -1 : 1));
}

/** 已经处理过的人，按标记时间倒序，界面上可以撤销 */
export function handledPeople(
  relations: Relation[],
  profiles: Profile[],
  viewerId: string,
): HandledPerson[] {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  return relations
    .filter((relation) => relation.viewerId === viewerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .flatMap((relation) => {
      const profile = byId.get(relation.targetId);
      return profile ? [{ profile: publicProfile(profile), state: relation.state }] : [];
    });
}
