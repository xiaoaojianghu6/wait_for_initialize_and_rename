"use client";

import { useState } from "react";
import type { Abilities, Evidence, FitMode, MatchingSpec, RoleNeed, SkillClaim, SkillLevel } from "@/matching/strategy-types";
import { FIT_LABEL, STRATEGY_LABEL } from "@/matching/scenes/templates";
import { TAXONOMY, normalizeTag, tagLabel, SKILL_LEVEL_LABEL, type TagKind } from "@/matching/taxonomy";
import { Chip, hint, input } from "./ui";

type Draft = Partial<MatchingSpec>;
const toggle = (values: string[], id: string) => values.includes(id) ? values.filter(v => v !== id) : [...values, id];
const split = (value: string) => [...new Set(value.split(/[,，、\n]/).map(v => v.trim()).filter(Boolean))];
const ACTIVITY_LEVEL_LABEL = { 1: "入门", 2: "有一定经验", 3: "熟练" } as const;

export function TextField({ label, value, onChange, placeholder, multiline = false }: {
  label: string; value?: string; onChange: (value: string) => void; placeholder?: string; multiline?: boolean;
}) {
  return <label className="mt-md block"><span className={hint}>{label}</span>
    {multiline ? <textarea className={`${input} mt-xs min-h-[4rem]`} value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
      : <input className={`${input} mt-xs`} value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder={placeholder} />}
  </label>;
}
export function NumberField({ label, value, onChange, min = 1, max = 1000 }: {
  label: string; value?: number; onChange: (value: number | undefined) => void; min?: number; max?: number;
}) {
  return <label className="mt-md block"><span className={hint}>{label}</span>
    <input type="number" min={min} max={max} className={`${input} mt-xs`} value={value ?? ""}
      onChange={e => onChange(e.target.value === "" ? undefined : e.target.valueAsNumber)} />
  </label>;
}
function TokenField({ label, values = [], onChange, placeholder }: {
  label: string; values?: string[]; onChange: (values: string[]) => void; placeholder?: string;
}) {
  const [text, setText] = useState(values.join("，"));
  return <TextField label={label} value={text} placeholder={placeholder} onChange={value => {
    setText(value); onChange(split(value));
  }} />;
}

/** 展示名来自同一标签表；自定义项经过同样的别名归一与去重。 */
export function TagPicker({ label, kind, values = [], onChange, max = 20 }: {
  label: string; kind: TagKind; values?: string[]; onChange: (values: string[]) => void; max?: number;
}) {
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [error, setError] = useState("");
  const tags = TAXONOMY.filter(t => t.kind === kind && (!domain || t.parentId === domain || t.id === domain));
  function select(id: string) {
    if (values.length >= max && !values.includes(id)) { setError(`最多选择 ${max} 个标签`); return; }
    onChange(toggle(values, id)); setError("");
  }
  function add() {
    try {
      const id = normalizeTag(query, kind);
      if (values.length >= max && !values.includes(id)) throw new Error(`最多选择 ${max} 个标签`);
      onChange([...new Set([...values, id])]); setQuery(""); setError("");
    } catch (error) { setError(error instanceof Error ? error.message : "标签格式不对"); }
  }
  return <fieldset className="mt-md"><legend className="text-sm font-medium">{label}</legend>
    {["direction", "interest", "skill"].includes(kind) && <label className="mt-xs block">
      <span className="sr-only">{label}领域筛选</span>
      <select className={input} value={domain} onChange={e => setDomain(e.target.value)}>
        <option value="">全部领域</option>
        {TAXONOMY.filter(t => t.kind === "domain").map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>
    </label>}
    <div className="mt-xs flex flex-wrap gap-xs">
      {tags.map(tag => <Chip key={tag.id} on={values.includes(tag.id)} onClick={() => select(tag.id)}>{tag.label}</Chip>)}
      {values.filter(id => !tags.some(t => t.id === id)).map(id => <Chip key={id} on onClick={() => onChange(values.filter(v => v !== id))}>{tagLabel(id)} ×</Chip>)}
    </div>
    <div className="mt-xs flex gap-xs">
      <input aria-label={`自定义${label}`} className={input} value={query} maxLength={40} placeholder="没有合适标签？补充一个"
        onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (query.trim()) add(); } }} />
      <button type="button" className="shrink-0 px-xs text-xs text-primary disabled:opacity-40" disabled={!query.trim()} onClick={add}>添加</button>
    </div>
    {error && <p role="alert" className="mt-xs text-xs text-danger">{error}</p>}
  </fieldset>;
}

export function SkillFields({ skills = [], onChange, requirements = false }: {
  skills?: SkillClaim[]; onChange: (skills: SkillClaim[]) => void; requirements?: boolean;
}) {
  return <div>
    <TagPicker label={requirements ? "必要技能" : "可提供的能力（自报）"} kind="skill" values={skills.map(s => s.id)}
      onChange={ids => onChange(ids.map(id => skills.find(s => s.id === id) ?? { id, level: 1 }))} />
    {skills.map(skill => <label key={skill.id} className="mt-xs flex items-center gap-sm">
      <span className="min-w-0 flex-1 text-xs">{tagLabel(skill.id)}{requirements ? "最低要求" : "熟练程度"}</span>
      <select aria-label={`${tagLabel(skill.id)}${requirements ? "最低要求" : "熟练程度"}`} className={`${input} w-auto`} value={skill.level}
        onChange={e => onChange(skills.map(s => s.id === skill.id ? { ...s, level: Number(e.target.value) as SkillLevel } : s))}>
        {Object.entries(SKILL_LEVEL_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>)}
  </div>;
}
const EVIDENCE_LABEL: Record<Evidence["kind"],string> = {
  self: "自我声明", learning: "学习经历", course: "课程项目", project: "实际项目", portfolio: "作品", task: "能独立完成的任务",
};
function EvidenceFields({ value = [], onChange }: { value?: Evidence[]; onChange: (value: Evidence[]) => void }) {
  return <div className="mt-md">
    <p className="text-sm font-medium">经历与能力证据（选填、未经平台核验）</p>
    {value.map((evidence, i) => <div key={i} className="mt-sm rounded-md border border-text/10 p-sm">
      <label className="block"><span className={hint}>证据类型</span>
        <select className={`${input} mt-xs`} value={evidence.kind} onChange={e => onChange(value.map((v, n) => n === i ? { ...v, kind: e.target.value as Evidence["kind"] } : v))}>
          {Object.entries(EVIDENCE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <TextField label="简述经历或能完成的任务" value={evidence.description} onChange={description => onChange(value.map((v, n) => n === i ? { ...v, description } : v))} multiline />
      <TextField label="作品链接（选填，http/https）" value={evidence.url} onChange={url => onChange(value.map((v, n) => n === i ? { ...v, url: url || undefined } : v))} />
      <button type="button" className="mt-xs text-xs text-primary" onClick={() => onChange(value.filter((_, n) => n !== i))}>移除此条</button>
    </div>)}
    {value.length < 5 && <button type="button" className="mt-sm text-xs text-primary" onClick={() => onChange([...value, { kind: "self", description: "" }])}>＋ 添加一条经历</button>}
  </div>;
}
export function AbilityFields({ value, onChange, compact = false }: { value: Abilities; onChange: (value: Abilities) => void; compact?: boolean }) {
  return <div>
    {!compact && <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">领域、方向与附加兴趣（选填）</summary>
      <TagPicker label="领域（选填）" kind="domain" values={value.domainIds} onChange={domainIds => onChange({ ...value, domainIds })} />
      <TagPicker label="具体方向（选填）" kind="direction" values={value.directionIds} onChange={directionIds => onChange({ ...value, directionIds })} />
      <TagPicker label="兴趣方向（选填）" kind="interest" values={value.interestIds} onChange={interestIds => onChange({ ...value, interestIds })} />
    </details>}
    <TagPicker label="愿意承担的角色（选填）" kind="role" values={value.willingRoleIds} onChange={willingRoleIds => onChange({ ...value, willingRoleIds })} />
    <SkillFields skills={value.skills} onChange={skills => onChange({ ...value, skills })} />
    <NumberField label="每周可投入小时（选填）" value={value.hoursPerWeek} min={0} max={168} onChange={hoursPerWeek => onChange({ ...value, hoursPerWeek })} />
    <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">经历与能力证据（选填）{value.evidence?.length ? ` · 已有 ${value.evidence.length} 条` : ""}</summary>
      <EvidenceFields value={value.evidence} onChange={evidence => onChange({ ...value, evidence })} />
    </details>
  </div>;
}

function RoleFields({ roles = [], onChange }: { roles?: RoleNeed[]; onChange: (roles: RoleNeed[]) => void }) {
  function update(i: number, value: RoleNeed) { onChange(roles.map((r,n) => i === n ? value : r)); }
  return <div>
    <TagPicker label="招募角色" kind="role" values={roles.map(r => r.id)} max={6}
      onChange={ids => onChange(ids.map(id => roles.find(r => r.id === id) ?? { id, count: 1, requiredSkills: [], optionalSkills: [] }))} />
    {roles.map((role,i) => <section key={role.id} className="mt-md rounded-md border border-text/10 p-sm">
      <h3 className="text-sm font-medium">{tagLabel(role.id)}</h3>
      <TextField label="职责说明（选填）" value={role.duties} onChange={duties => update(i,{ ...role,duties })} />
      <NumberField label="该角色需要人数" value={role.count} max={20} onChange={count => update(i,{ ...role,count: count ?? 1 })} />
      <SkillFields requirements skills={role.requiredSkills.map(s => ({id:s.id,level:s.minLevel}))}
        onChange={skills => update(i,{ ...role,requiredSkills:skills.map(s => ({id:s.id,minLevel:s.level})) })} />
      <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">加分技能（选填）{role.optionalSkills.length ? ` · 已选 ${role.optionalSkills.length} 项` : ""}</summary>
        <TagPicker label="加分技能" kind="skill" values={role.optionalSkills} onChange={optionalSkills => update(i,{ ...role,optionalSkills })} />
      </details>
    </section>)}
  </div>;
}

export function MatchingFields({ value, onChange, side, scene }: {
  value: Draft; onChange: (value: Draft) => void; side: "supply" | "demand"; scene: string;
}) {
  const set = (patch: Draft) => onChange({ ...value, ...patch });
  const org = value.strategy === "organization_role_fit";
  const shared = value.strategy === "shared_intent";
  const supply = value.strategy === "supply_demand";
  const modes = [value.fitMode, ...(value.additionalFitModes ?? [])];
  const roles = modes.some(m => m === "role_fit" || m === "capability_complementarity");
  const interest = modes.includes("interest_fit");
  return <section className="mt-lg border-t border-text/10 pt-md">
    <p className="text-sm font-medium">{value.strategy ? STRATEGY_LABEL[value.strategy] : "匹配条件"}</p>
    <label className="mt-md block"><span className={hint}>{supply ? "这次供需意愿（必选）" : "这次参与意愿（必选）"}</span>
      <select className={`${input} mt-xs`} value={value.willingness ?? ""} onChange={e => set({ willingness: e.target.value as MatchingSpec["willingness"] })}>
        <option value="" disabled>请选择这次是否愿意参与</option>
        <option value="interested">明确愿意</option><option value="maybe">还在考虑，需要进一步确认</option><option value="not_interested">不参与本次，暂不接受匹配</option>
      </select>
    </label>
    <p className="mt-xs text-xs text-text/50">兴趣不代表这次有意愿；申请后仍需对方确认。</p>
    {supply && <>
      <TextField label={scene === "venue" ? "资源名称或编号（选填）" : value.scenarioId === "borrow" ? "物品类别（必填，例：羽毛球拍）" : "供需对象（选填，例：雨伞、快递）"}
        value={value.resourceId} onChange={resourceId => set({ resourceId })} />
      <NumberField label={side === "supply" ? "可提供数量" : "需要数量"} value={value.quantity ?? 1} onChange={quantity => set({ quantity })} />
      {scene === "venue" && <NumberField label={side === "supply" ? "场地实际容量（人数，选填）" : "实际使用人数（选填）"}
        value={side === "supply" ? value.resourceCapacity : value.participants} max={200} onChange={n => set(side === "supply" ? {resourceCapacity:n} : {participants:n})} />}
    </>}
    {(shared || org) && <TextField label={org ? "组织或项目主题（选填）" : "具体活动主题（选填）"} value={value.topic} onChange={topic => set({ topic })} placeholder={shared ? "例：周六双打、电影名称、讲座主题" : "例：人像摄影、校园服务机器人"} />}
    {shared && <>
      <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">补充兴趣、偏好与参与条件（选填）</summary>
        <TagPicker label="对活动的兴趣（选填）" kind="interest" values={value.interestIds} onChange={interestIds => set({ interestIds })} />
        <TokenField label="参与偏好（选填，用逗号分开）" values={value.preferences} onChange={preferences => set({ preferences })} placeholder="例：休闲双打、新手友好" />
        {side === "supply" && <TokenField label="必须满足的参与条件（选填，用逗号分开）" values={value.requiredPreferences} onChange={requiredPreferences => set({ requiredPreferences })} placeholder="只填真正必须的条件，候选人需明确选择" />}
      </details>
      <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">运动或活动水平（按需填写）</summary>
        <label className="mt-sm block"><span className={hint}>我的水平（选填）</span>
          <select className={`${input} mt-xs`} value={value.level ?? ""} onChange={e => set({ level:e.target.value ? Number(e.target.value) as SkillLevel : undefined })}>
            <option value="">不填</option>{Object.entries(ACTIVITY_LEVEL_LABEL).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {side === "supply" && <>
          <label className="mt-md block"><span className={hint}>对参与者水平的要求</span>
            <select className={`${input} mt-xs`} value={value.levelRule ?? "any"} onChange={e => set({ levelRule:e.target.value as MatchingSpec["levelRule"] })}>
              <option value="any">不限水平</option><option value="at_least">至少达到指定水平</option><option value="similar">希望水平接近</option>
            </select>
          </label>
          {value.levelRule && value.levelRule !== "any" && <label className="mt-md block"><span className={hint}>{value.levelRule === "similar" ? "希望接近的水平" : "最低水平"}</span>
            <select className={`${input} mt-xs`} value={value.requiredLevel ?? ""} onChange={e => set({requiredLevel:Number(e.target.value) as SkillLevel})}>
              <option value="" disabled>请选择</option>{Object.entries(ACTIVITY_LEVEL_LABEL).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>}
        </>}
      </details>
    </>}
    {org && <>
      <label className="mt-md block"><span className={hint}>主要招募方式</span>
        <select className={`${input} mt-xs`} value={value.fitMode} onChange={e => set({ fitMode:e.target.value as FitMode, additionalFitModes:(value.additionalFitModes ?? []).filter(m => m !== e.target.value) })}>
          {Object.entries(FIT_LABEL).map(([v,l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {side === "supply" && <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">补充招募维度（选填）</summary>
        <div className="mt-xs flex flex-wrap gap-xs">{(Object.keys(FIT_LABEL) as FitMode[]).filter(m => m !== value.fitMode).map(mode =>
          <Chip key={mode} on={value.additionalFitModes?.includes(mode) ?? false} onClick={() => set({ additionalFitModes:toggle(value.additionalFitModes ?? [],mode) as FitMode[] })}>{FIT_LABEL[mode]}</Chip>)}</div>
      </details>}
      <TextField label="组织名称（选填）" value={value.organizationName} onChange={organizationName => set({ organizationName })} />
      <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">领域与具体方向（选填）</summary>
        <TagPicker label="领域（选填）" kind="domain" values={value.domainIds} onChange={domainIds => set({ domainIds })} />
        <TagPicker label="具体方向（选填）" kind="direction" values={value.directionIds} onChange={directionIds => set({ directionIds })} />
      </details>
      {interest && <>
        <TagPicker label={side === "supply" ? "组织兴趣方向（至少一项）" : "我的兴趣方向（选填）"} kind="interest" values={value.interestIds} onChange={interestIds => set({ interestIds })} />
        <TextField label="日常活动（选填）" value={value.dailyActivities} onChange={dailyActivities => set({ dailyActivities })} placeholder="例：每周外拍、作品交流；不要求设备和经验" />
      </>}
      {roles && side === "supply" && <>
        <TextField label="所属部门（选填）" value={value.department} onChange={department => set({ department })} />
        <RoleFields roles={value.roles} onChange={roles => set({ roles })} />
      </>}
      {modes.includes("capability_complementarity") && <>
        <TextField label={side === "supply" ? "项目目标（必填）" : "希望参与的项目目标（选填）"} value={value.goal} onChange={goal => set({ goal })} multiline />
        <TextField label="项目阶段（选填）" value={value.stage} onChange={stage => set({ stage })} placeholder="例：概念验证、原型开发" />
      </>}
      {side === "supply" ? <NumberField label="每周最低投入小时（选填）" value={value.minHoursPerWeek} min={0} max={168} onChange={minHoursPerWeek => set({ minHoursPerWeek })} />
        : roles ? <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">本次角色与能力（按需补充）{value.skills?.length ? ` · 已填 ${value.skills.length} 项能力` : ""}</summary>
            <p className="mt-xs text-xs text-text/50">仅补充本次岗位或项目需要的资料；信息卡中已有的能力会复用，专业不能代替技能。</p>
            <AbilityFields compact value={value} onChange={abilities => set(abilities)} />
          </details>
          : <NumberField label="每周可投入小时（选填）" value={value.hoursPerWeek} min={0} max={168} onChange={hoursPerWeek => set({ hoursPerWeek })} />}
      {roles && side === "demand" && <p className="mt-sm text-xs text-text/50">只补充本次角色相关能力；也会使用个人卡中的可选合作资料。专业不等于能力，资料为自报。</p>}
    </>}
    <details className="mt-md"><summary className="cursor-pointer text-xs text-primary">时间和区域限制（选填）</summary>
      <NumberField label="需要的最短共同时间（分钟）" value={value.durationMinutes} max={10080} onChange={durationMinutes => set({ durationMinutes })} />
      <p className="mt-xs text-xs text-text/50">只计算从现在开始的共同可用时间；留空时默认至少有 1 分钟交集，不代表能完成整个活动。</p>
      <label className="mt-md block"><span className={hint}>{shared ? "活动时段要求" : "时间要求"}</span>
        <select className={`${input} mt-xs`} value={value.timeRule ?? "overlap"} onChange={e => set({ timeRule:e.target.value as MatchingSpec["timeRule"] })}>
          <option value="overlap">有足够共同时间即可</option>
          <option value="cover">{supply ? "供应时间须覆盖需求完整时段"
            : side === "supply" ? "参与者须全程参加我填写的时段" : "对方须能一起全程参与我填写的时段"}</option>
        </select>
      </label>
      {value.timeRule === "cover" && <p className="mt-xs text-xs text-text/50">{supply
        ? "供给方的可用时间须完整覆盖需求方填写的时段；需求时段已经开始时不再推荐。"
        : "对方的可参与时间须完整覆盖你在第 2 步填写的整个时段；该时段已经开始时不再推荐。"}最短共同时间与完整覆盖条件会同时检查。</p>}
      <label className="mt-md flex items-center gap-xs text-xs"><input type="checkbox" checked={value.sameAreaOnly ?? false} onChange={e => set({sameAreaOnly:e.target.checked})} />必须在我所选区域</label>
    </details>
  </section>;
}
