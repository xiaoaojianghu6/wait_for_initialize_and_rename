import type { SceneKey } from "../item";
import type { FitMode, RelationshipKind, StrategyKey } from "../strategy-types";

export type ScenarioTemplate = {
  id: string; scene: SceneKey; kind: string; strategy: StrategyKey; fitMode?: FitMode;
  relationship: RelationshipKind; interestIds?: string[];
};
const supply = (id: string, scene: SceneKey, kind: string): ScenarioTemplate =>
  ({ id, scene, kind, strategy: "supply_demand", relationship: "exchange" });
const shared = (id: string, kind: string, interest?: string): ScenarioTemplate =>
  ({ id, scene: "group", kind, strategy: "shared_intent", relationship: "participation",
     interestIds: interest ? [`interest:${interest}`] : [] });
const org = (id: string, kind: string, fitMode: FitMode): ScenarioTemplate =>
  ({ id, scene: "group", kind, strategy: "organization_role_fit", fitMode,
     relationship: fitMode === "capability_complementarity" ? "team_membership" : "membership" });

/** 保留全部旧 kind，新增场景也只在此登记。 */
export const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  supply("lost_found","pair","失物招领"), supply("express","pair","代取快递"),
  supply("queue","pair","代排队"), supply("borrow","pair","借东西"),
  supply("group_buy","pair","拼单"), supply("other_supply","pair","其他"),
  supply("venue_badminton","venue","羽毛球"), supply("venue_basketball","venue","篮球"),
  supply("venue_table_tennis","venue","乒乓球"), supply("venue_classroom","venue","教室"),
  supply("venue_meeting","venue","会议室"), supply("venue_seat","venue","自习座位"),
  shared("movie","看电影","movie"), shared("meal","约饭","meal"),
  shared("sports","运动"), shared("badminton","羽毛球","badminton"),
  shared("basketball","篮球","basketball"), shared("running","跑步","running"),
  shared("football","足球","football"), shared("lecture","听讲座","lecture"),
  shared("campus_event","校园活动"), shared("volunteer","志愿活动","volunteer"),
  shared("study","自习","study"), shared("other_activity","其他活动"),
  org("club","社团招新","interest_fit"), org("department","社团部门招募","role_fit"),
  org("contest","竞赛组队","capability_complementarity"),
  org("innovation","大创项目","capability_complementarity"),
  org("robotics","机器人竞赛","capability_complementarity"),
  org("hackathon","黑客松","capability_complementarity"),
];
export function templateFor(scene: string, kind: string): ScenarioTemplate | null {
  return SCENARIO_TEMPLATES.find(t => t.scene === scene && t.kind === kind) ?? null;
}
export const STRATEGY_LABEL: Record<StrategyKey,string> = {
  supply_demand: "供需匹配", shared_intent: "共同意愿", organization_role_fit: "组织与角色适配",
};
export const FIT_LABEL: Record<FitMode,string> = {
  interest_fit: "兴趣适配", role_fit: "角色适配", capability_complementarity: "能力互补",
};
