/** V0.2 的可选结构化资料；旧 Item/Profile 不需要补齐这些字段。 */
export type StrategyKey = "supply_demand" | "shared_intent" | "organization_role_fit";
export type FitMode = "interest_fit" | "role_fit" | "capability_complementarity";
export type RelationshipKind = "exchange" | "participation" | "membership" | "team_membership";
export type Willingness = "interested" | "maybe" | "not_interested";
export type SkillLevel = 1 | 2 | 3;

export type Evidence = {
  kind: "self" | "learning" | "course" | "project" | "portfolio" | "task";
  description: string;
  url?: string;
};
export type SkillClaim = { id: string; level: SkillLevel };
export type SkillRequirement = { id: string; minLevel: SkillLevel };
export type RoleNeed = {
  id: string;
  duties?: string;
  count: number;
  requiredSkills: SkillRequirement[];
  optionalSkills: string[];
};
export type Abilities = {
  domainIds?: string[];
  directionIds?: string[];
  interestIds?: string[];
  willingRoleIds?: string[];
  skills?: SkillClaim[];
  evidence?: Evidence[];
  hoursPerWeek?: number;
};

export type MatchingSpec = Abilities & {
  version: 2;
  scenarioId: string;
  strategy: StrategyKey;
  fitMode?: FitMode;
  additionalFitModes?: FitMode[];
  willingness: Willingness;
  topic?: string;
  preferences?: string[];
  requiredPreferences?: string[];
  level?: SkillLevel;
  levelRule?: "any" | "at_least" | "similar";
  requiredLevel?: SkillLevel;
  roles?: RoleNeed[];
  goal?: string;
  stage?: string;
  organizationName?: string;
  dailyActivities?: string;
  department?: string;
  minHoursPerWeek?: number;
  resourceId?: string;
  quantity?: number;
  resourceCapacity?: number;
  participants?: number;
  durationMinutes?: number;
  timeRule?: "overlap" | "cover";
  sameAreaOnly?: boolean;
  acceptableAreas?: import("./zones").AreaKey[];
};
