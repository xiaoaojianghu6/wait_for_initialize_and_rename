import type { Item } from "@/matching/item";
import { tagLabel,SKILL_LEVEL_LABEL } from "@/matching/taxonomy";

/** 推荐与申请共用的机会摘要；让用户看到决策所需条件，而不展示内部排序分。 */
export function MatchingSummary({item}:{item:Item}) {
  const s=item.matching;
  if(!s)return null;
  const fields:[string,string|undefined][]=[
    ["具体主题",s.topic],["组织",s.organizationName],["日常活动",s.dailyActivities],
    ["部门",s.department],["项目目标",s.goal],["项目阶段",s.stage],
    ["资源",s.resourceId],["数量",s.quantity==null?undefined:String(s.quantity)],
    ["场地容量",s.resourceCapacity==null?undefined:`${s.resourceCapacity} 人`],
    ["使用人数",s.participants==null?undefined:`${s.participants} 人`],
    ["最低投入",s.minHoursPerWeek==null?undefined:`每周 ${s.minHoursPerWeek} 小时`],
    ["本次可投入",s.hoursPerWeek==null?undefined:`每周 ${s.hoursPerWeek} 小时（自报）`],
  ];
  return <div className="mt-sm grid gap-xs text-xs text-text/70">
    {fields.filter(([,v])=>v).map(([label,value])=><p key={label}><span className="text-text/50">{label}：</span>{value}</p>)}
    {s.roles?.map(role=><div key={role.id} className="rounded-md bg-text/5 p-xs">
      <p>所需角色：{tagLabel(role.id)} · 招募 {role.count} 人</p>
      {role.duties&&<p>职责：{role.duties}</p>}
      {role.requiredSkills.length>0&&<p>必要能力：{role.requiredSkills.map(v=>`${tagLabel(v.id)}（${SKILL_LEVEL_LABEL[v.minLevel]}）`).join("、")}</p>}
      {role.optionalSkills.length>0&&<p>加分能力：{role.optionalSkills.map(tagLabel).join("、")}</p>}
    </div>)}
    {s.skills?.length ? <p>本次自报能力：{s.skills.map(v=>`${tagLabel(v.id)}（${SKILL_LEVEL_LABEL[v.level]}）`).join("、")}，未经平台核验。</p>:null}
    {s.evidence?.map((v,i)=><p key={i}>经历线索（自述）：{v.description}{v.url&&<> · <a className="text-primary underline" href={v.url} target="_blank" rel="noreferrer">查看作品</a></>}</p>)}
  </div>;
}
