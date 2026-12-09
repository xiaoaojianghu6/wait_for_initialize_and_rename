/**
 * 视图类型：接口返回什么、页面画什么。
 *
 * 放在这里是因为页面和服务端都要用，而 service.ts 依赖 node:fs，
 * 不能被客户端组件 import。
 *
 * 联系方式闸门：Profile 带 contact，PublicProfile 不带。
 * 服务端只在「本人」或「已撮合成功」时给带 contact 的 Profile。
 */

import type { Block, Reason } from "./engine";
import type { InterestState, InterestVia } from "./interest";
import type { Item } from "./item";
import type { Profile, PublicProfile } from "./profile";

export type ItemView = Item;

export type MatchRow = {
  candidate: ItemView;
  /** 联系方式只在已撮合成功时给出 */
  profile: Profile | PublicProfile;
  verdict: "match" | "blocked";
  score: number;
  reasons: Reason[];
  blockedBy: Block | null;
  /** 对方供应侧还剩几个名额，没有上限为 null */
  slotsLeft: number | null;
};

export type MatchView = {
  item: ItemView;
  expired: boolean;
  /** 语义通道说明，原样显示 */
  semanticLabel: string;
  slotsLeft: number | null;
  results: MatchRow[];
};

export type InterestView = {
  id: string;
  state: InterestState;
  via: InterestVia;
  createdAt: string;
  decidedAt: string | null;
  fromItem: ItemView;
  toItem: ItemView;
  fromProfile: Profile | PublicProfile;
  toProfile: Profile | PublicProfile;
  /** 两条地点之间的步行时间（分钟）。任一方没选地点或算不出路线时为 null */
  walkMinutes: number | null;
};

export type InboxView = {
  /** 别人申请我的，待我确认 */
  incoming: InterestView[];
  /** 我申请别人的 */
  outgoing: InterestView[];
};

export function hasContact(p: Profile | PublicProfile): p is Profile {
  return "contact" in p;
}
