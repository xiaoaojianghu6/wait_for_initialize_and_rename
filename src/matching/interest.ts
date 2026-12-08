/**
 * 对接申请：我想和这条条目对上。
 *
 * 申请只是「已申请，等待对方确认」，对方同意才算撮合成功。
 * 场地的报名也只是进候选列表，界面不能写「报名成功」。
 * 联系方式在 state 变成 accepted 之后才互相公开。
 */

export type InterestState = "pending" | "accepted" | "declined";

export type InterestVia = "manual" | "random";

export type Interest = {
  id: string;
  /** 发起方的条目 */
  fromItemId: string;
  /** 被申请方的条目 */
  toItemId: string;
  fromProfileId: string;
  toProfileId: string;
  state: InterestState;
  /** random 表示双方都勾了随机组队，系统直接配对，没有确认环节 */
  via: InterestVia;
  createdAt: string;
  decidedAt: string | null;
};

export const INTEREST_STATE_LABEL: Record<InterestState, string> = {
  pending: "已申请，等待对方确认",
  accepted: "撮合成功",
  declined: "对方婉拒",
};

export function newInterestId(): string {
  return `int-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
