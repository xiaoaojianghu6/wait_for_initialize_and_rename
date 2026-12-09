/**
 * 认识关系：谁已经被标记成「已经认识」，谁被标记成「不想认识」。
 *
 * 两种标记都不再出现在推荐里，但可以撤销。信息卡是双向的，
 * 关系是单向的：我标记了不想认识，对方那边不受影响。
 */

export type RelationState = "known" | "dismissed";

export type Relation = {
  id: string;
  /** 谁标的 */
  viewerId: string;
  /** 标的谁 */
  targetId: string;
  state: RelationState;
  createdAt: string;
};

export const RELATION_LABEL: Record<RelationState, string> = {
  known: "已认识",
  dismissed: "不想认识",
};

export function isRelationState(value: unknown): value is RelationState {
  return value === "known" || value === "dismissed";
}
