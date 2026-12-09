/**
 * 场景：条目的类型。
 *
 * 三个场景共用同一套打分（硬拦 + 规则分 + 语义分），区别只在词表、
 * 自由文本字段和供应侧要不要填人数上限。组队（group）做得最深：
 * 人数上限、满员下架、随机组队。
 *
 * 充电协调不做。
 */

import type { SceneKey } from "../item";

export type FreeformField = {
  key: string;
  label: string;
  placeholder: string;
};

export type SceneConfig = {
  key: SceneKey;
  label: string;
  /** 选场景时的一句话说明 */
  blurb: string;
  /** 供应侧按钮上的说法 */
  supplyLabel: string;
  /** 需求侧按钮上的说法 */
  demandLabel: string;
  /**
   * 选项词表。kind 是种类，种类不同直接硬拦。
   * 每个字段都可以出现「不确定」（表示不挑）；kind 另外允许自己填，
   * 填的词只跟完全一样的种类匹配。
   */
  vocab: Record<string, string[]>;
  fieldLabels: Record<string, string>;
  /** 除种类以外参与规则打分的选项字段，按顺序最多取两项 */
  compareFields: string[];
  freeformFields: FreeformField[];
  /** 供应侧是否要填人数上限 */
  peopleMax: boolean;
  /** 候选卡要不要把对方的标签和自我介绍放出来：组队看人，丢东西和转场地看事 */
  personLead: boolean;
};

const PAIR: SceneConfig = {
  key: "pair",
  label: "人找人",
  blurb: "丢了东西、代取快递、借东西、拼单",
  supplyLabel: "我有",
  demandLabel: "我要",
  vocab: {
    kind: ["失物招领", "代取快递", "代排队", "借东西", "拼单", "其他"],
  },
  fieldLabels: { kind: "类型" },
  compareFields: [],
  freeformFields: [
    {
      key: "description",
      label: "具体情况",
      placeholder: "例：12 月 8 日下午在东九楼 302 捡到一把黑色雨伞",
    },
    { key: "requirements", label: "要求", placeholder: "例：失主请说清伞柄上的挂件" },
  ],
  peopleMax: false,
  personLead: false,
};

const GROUP: SceneConfig = {
  key: "group",
  label: "拉人组队",
  blurb: "看电影、约饭、运动、社团招新、竞赛",
  supplyLabel: "我拉人",
  demandLabel: "我想参加",
  vocab: {
    kind: ["看电影", "约饭", "运动", "社团招新", "竞赛组队", "志愿活动", "自习", "其他活动"],
    commitment: ["一次", "每周一次", "短期", "长期", "不确定"],
  },
  fieldLabels: { kind: "类型", commitment: "投入强度" },
  compareFields: ["commitment"],
  freeformFields: [
    {
      key: "description",
      label: "活动内容",
      placeholder: "例：周六下午看《寻梦环游记》，看完去吃火锅",
    },
    { key: "requirements", label: "要求", placeholder: "例：能准时到就行" },
  ],
  peopleMax: true,
  personLead: true,
};

const VENUE: SceneConfig = {
  key: "venue",
  label: "场地转让",
  blurb: "羽毛球、篮球、教室、会议室、自习座位",
  supplyLabel: "我有场地",
  demandLabel: "我要场地",
  vocab: {
    kind: ["羽毛球", "篮球", "乒乓球", "教室", "会议室", "自习座位", "其他"],
    capacity: ["1-2人", "3-4人", "5-6人", "7-10人", "10人以上", "不确定"],
  },
  fieldLabels: { kind: "类型", capacity: "容量" },
  compareFields: ["capacity"],
  freeformFields: [
    {
      key: "description",
      label: "场地情况",
      placeholder: "例：周六 14:00-16:00 韵苑羽毛球馆 3 号场，我去不了",
    },
    { key: "requirements", label: "转让条件", placeholder: "例：原价转" },
  ],
  peopleMax: false,
  personLead: false,
};

export const SCENES: Record<SceneKey, SceneConfig> = { pair: PAIR, group: GROUP, venue: VENUE };

export function getScene(key: string): SceneConfig | null {
  return (SCENES as Record<string, SceneConfig | undefined>)[key] ?? null;
}

export function listScenes(): SceneConfig[] {
  return [PAIR, GROUP, VENUE];
}
