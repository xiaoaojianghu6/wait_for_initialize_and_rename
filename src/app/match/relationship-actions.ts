import type { RelationshipKind } from "@/matching/strategy-types";

export const EXIT_LABEL: Record<RelationshipKind,string> = {
  participation:"退出活动",membership:"退出社团",team_membership:"退出项目团队",exchange:"取消供需对接",
};
export function exitConfirmation(kind:RelationshipKind) {
  return {
    title:EXIT_LABEL[kind],label:`确认${EXIT_LABEL[kind]}`,
    detail:kind==="exchange"
      ? "这会取消当前供需对接并释放本次资源占用，双方可重新寻找对接。"
      : "这会撤销当前参与或成员关系，并释放本次招募名额。",
    contact:"本关系的联系方式授权将撤销；如果双方没有其他有效确认关系，联系方式会重新锁定。已经获知的信息无法从对方记忆中收回。",
    notification:"演示环境只在页面约每 10 秒刷新站内状态，不发送站外通知，也不提供实时推送。",
  };
}
