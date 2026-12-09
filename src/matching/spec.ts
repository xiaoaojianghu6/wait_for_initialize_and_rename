import type { Item, Side } from "./item";
import { templateFor } from "./scenes/templates";
import { normalizeTag, normalizeTags } from "./taxonomy";
import { isArea } from "./zones";
import type { Abilities, Evidence, FitMode, MatchingSpec, RelationshipKind, RoleNeed, SkillClaim, SkillLevel } from "./strategy-types";

export type EffectiveSpec = MatchingSpec & { legacy: boolean };
const FIT_MODES: FitMode[] = ["interest_fit","role_fit","capability_complementarity"];
const object = (raw: unknown, label: string): Record<string,unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${label}须为对象`);
  return raw as Record<string,unknown>;
};
function text(raw: unknown, label: string, max = 300): string | undefined {
  if (raw == null || raw === "") return undefined;
  if (typeof raw !== "string" || raw.trim().length > max) throw new Error(`${label}须为不超过 ${max} 字的文字`);
  return raw.trim() || undefined;
}
function number(raw: unknown, label: string, min: number, max: number, integer = false): number | undefined {
  if (raw == null) return undefined;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min || raw > max || (integer && !Number.isInteger(raw)))
    throw new Error(`${label}须为 ${min}–${max} 的${integer ? "整数" : "数字"}`);
  return raw;
}
function strings(raw: unknown, label: string): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 12) throw new Error(`${label}最多 12 项`);
  return [...new Set(raw.map(v => {
    const s = text(v, label, 60);
    if (!s) throw new Error(`${label}不能包含空项`);
    return s.normalize("NFKC").toLowerCase();
  }))];
}
function level(raw: unknown, label: string): SkillLevel {
  return (number(raw, label, 1, 3, true) ?? 1) as SkillLevel;
}
function skills(raw: unknown): SkillClaim[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 20) throw new Error("技能最多 20 项");
  const map = new Map<string, SkillClaim>();
  for (const entry of raw) {
    const s = object(entry, "技能");
    if (typeof s.id !== "string") throw new Error("技能缺少标签 ID");
    const id = normalizeTag(s.id,"skill");
    const value = level(s.level,"技能程度");
    map.set(id,{ id, level: Math.max(value,map.get(id)?.level ?? 1) as SkillLevel });
  }
  return [...map.values()];
}
function evidence(raw: unknown): Evidence[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 6) throw new Error("能力证据最多 6 项");
  const kinds = ["self","learning","course","project","portfolio","task"];
  return raw.map(v => {
    const e = object(v,"能力证据");
    if (typeof e.kind !== "string" || !kinds.includes(e.kind)) throw new Error("能力证据类型不对");
    const description = text(e.description,"证据说明",300);
    if (!description) throw new Error("请填写证据说明");
    const url = text(e.url,"作品链接",500);
    if (url) {
      let valid = false;
      try { valid = ["http:","https:"].includes(new URL(url).protocol); } catch { /* invalid */ }
      if (!valid) throw new Error("作品链接只接受 http/https 地址");
    }
    return { kind: e.kind as Evidence["kind"], description, ...(url ? {url} : {}) };
  });
}
export function parseAbilities(raw: unknown): Abilities {
  const a = object(raw,"能力资料");
  return {
    domainIds: normalizeTags(a.domainIds,"domain"),
    directionIds: normalizeTags(a.directionIds,"direction"),
    interestIds: normalizeTags(a.interestIds,"interest"),
    willingRoleIds: normalizeTags(a.willingRoleIds,"role"),
    skills: skills(a.skills),
    evidence: evidence(a.evidence),
    hoursPerWeek: number(a.hoursPerWeek,"每周可投入小时",0,168),
  };
}
function roles(raw: unknown): RoleNeed[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 6) throw new Error("一个机会最多设置 6 个角色");
  const seen = new Set<string>();
  return raw.map(v => {
    const r = object(v,"所需角色");
    if (typeof r.id !== "string") throw new Error("角色缺少标签 ID");
    const id = normalizeTag(r.id,"role");
    if (seen.has(id)) throw new Error("同一角色请合并填写人数");
    seen.add(id);
    const required = r.requiredSkills;
    if (required != null && (!Array.isArray(required) || required.length > 20)) throw new Error("必要技能最多 20 项");
    const requiredSkills = new Map<string, {id: string; minLevel: SkillLevel}>();
    for (const value of (required ?? []) as unknown[]) {
      const s = object(value,"必要技能");
      if (typeof s.id !== "string") throw new Error("必要技能缺少标签 ID");
      const skillId = normalizeTag(s.id,"skill");
      const minLevel = level(s.minLevel,"必要技能程度");
      requiredSkills.set(skillId,{ id: skillId, minLevel: Math.max(minLevel,requiredSkills.get(skillId)?.minLevel ?? 1) as SkillLevel });
    }
    return { id, count: number(r.count,"角色名额",1,20,true) ?? 1,
      duties: text(r.duties,"角色职责"), requiredSkills: [...requiredSkills.values()],
      optionalSkills: normalizeTags(r.optionalSkills,"skill").filter(s => !requiredSkills.has(s)) };
  });
}

export function parseMatchingSpec(raw: unknown, scene: string, kind: string, side: Side): MatchingSpec {
  const a = object(raw,"匹配资料");
  const template = templateFor(scene,kind);
  if (!template) throw new Error("场景模板不存在");
  if (a.version !== 2) throw new Error("匹配资料版本须为 2");
  if (a.scenarioId != null && a.scenarioId !== template.id) throw new Error("具体场景与类型不一致");
  if (a.strategy != null && a.strategy !== template.strategy) throw new Error("不能覆盖场景的主要匹配策略");
  if (typeof a.willingness !== "string" || !["interested","maybe","not_interested"].includes(a.willingness)) throw new Error("请明确本次参与意愿");
  const fitMode = (a.fitMode ?? template.fitMode) as FitMode | undefined;
  if (fitMode != null && (template.strategy !== "organization_role_fit" || !FIT_MODES.includes(fitMode))) throw new Error("组织适配模式不对");
  const additional = a.additionalFitModes ?? [];
  if (!Array.isArray(additional) || additional.some(v => !FIT_MODES.includes(v)) ||
      (template.strategy !== "organization_role_fit" && additional.length)) throw new Error("附加适配模式不对");
  const acceptableAreas = a.acceptableAreas ?? [];
  if (!Array.isArray(acceptableAreas) || acceptableAreas.some(v => !isArea(v))) throw new Error("可接受区域不对");
  for (const key of ["sameAreaOnly"]) {
    if (a[key] != null && typeof a[key] !== "boolean") throw new Error("同区限制须为布尔值");
  }
  if (a.timeRule != null && a.timeRule !== "overlap" && a.timeRule !== "cover") throw new Error("时间规则不对");
  if (a.levelRule != null && (typeof a.levelRule !== "string" || !["any","at_least","similar"].includes(a.levelRule))) throw new Error("运动水平规则不对");
  const spec: MatchingSpec = {
    ...parseAbilities(a), version: 2, scenarioId: template.id, strategy: template.strategy,
    willingness: a.willingness as MatchingSpec["willingness"], fitMode,
    additionalFitModes: [...new Set(additional as FitMode[])].filter(v => v !== fitMode),
    topic: text(a.topic,"具体主题",100),
    preferences: strings(a.preferences,"活动偏好"),
    requiredPreferences: strings(a.requiredPreferences,"必要参与条件"),
    level: a.level == null ? undefined : level(a.level,"运动水平"),
    requiredLevel: a.requiredLevel == null
      ? (a.levelRule === "similar" && a.level != null ? level(a.level,"本人水平") : undefined)
      : level(a.requiredLevel,"要求水平"),
    levelRule: (a.levelRule ?? "any") as MatchingSpec["levelRule"],
    roles: roles(a.roles),
    goal: text(a.goal,"项目目标"), stage: text(a.stage,"项目阶段",80),
    organizationName: text(a.organizationName,"组织名称",80),
    dailyActivities: text(a.dailyActivities,"日常活动"),
    department: text(a.department,"所属部门",80),
    minHoursPerWeek: number(a.minHoursPerWeek,"每周投入要求",0,168),
    quantity: number(a.quantity,"资源数量",1,1000,true),
    resourceCapacity: number(a.resourceCapacity,"资源容量",1,200,true),
    participants: number(a.participants,"需要容纳的人数",1,200,true),
    durationMinutes: number(a.durationMinutes,"最短共同时间",1,10080,true),
    timeRule: (a.timeRule ?? (scene === "venue" ? "cover" : "overlap")) as MatchingSpec["timeRule"],
    sameAreaOnly: a.sameAreaOnly === true,
    acceptableAreas: [...new Set(acceptableAreas)] as MatchingSpec["acceptableAreas"],
  };
  const resource = text(a.resourceId,"资源类别",60);
  spec.resourceId = resource?.normalize("NFKC").toLowerCase().replace(/\s+/g," ");
  if (spec.levelRule !== "any" && spec.requiredLevel == null) throw new Error("启用水平限制时请填写要求水平");
  if (template.strategy === "supply_demand" && template.id === "borrow" && !spec.resourceId) throw new Error("借东西请填写具体资源类别");
  if (template.strategy === "organization_role_fit" && side === "supply") {
    const modes = [fitMode,...(spec.additionalFitModes ?? [])];
    if (modes.includes("interest_fit") && !spec.interestIds?.length) throw new Error("兴趣招募请至少选择一个兴趣方向");
    if (modes.some(m => m === "role_fit" || m === "capability_complementarity") && !spec.roles?.length) throw new Error("岗位或项目招募请填写所需角色");
    if (modes.includes("capability_complementarity") &&
        (!spec.goal || !spec.roles?.some(r => r.requiredSkills.length))) throw new Error("项目招募请明确目标与必要技能");
  }
  return spec;
}

/** 旧条目仍可读。只依据已有选项适配，不从专业/简介捏造技能或角色。 */
export function specFor(item: Item): EffectiveSpec {
  const template = templateFor(item.scene,item.choices?.kind);
  if (!template) throw new Error("场景模板不存在");
  if (item.matching) return { ...parseMatchingSpec(item.matching,item.scene,item.choices.kind,item.side), legacy: false };
  return {
    version: 2, scenarioId: template.id, strategy: template.strategy, fitMode: template.fitMode,
    willingness: "interested", interestIds: template.interestIds ?? [],
    preferences: [], requiredPreferences: [], roles: [], skills: [], willingRoleIds: [],
    quantity: 1, timeRule: "overlap", legacy: true,
  };
}
export function relationshipFor(item: Item): RelationshipKind {
  specFor(item); // 校验存量资料；关系取决于机会性质，不随算法子模式变化。
  return templateFor(item.scene,item.choices.kind)!.relationship;
}
