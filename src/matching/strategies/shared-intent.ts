import { addArea,addInterests,addIntent,addTime,intersect } from "./common";
import { initial,reason,stop,type PairContext } from "./types";
export function sharedIntent(c:PairContext) {
  const e = initial("shared_intent");
  e.textWeight = 2;
  const topicA=c.a.topic?.normalize("NFKC").trim().toLowerCase();
  const topicB=c.b.topic?.normalize("NFKC").trim().toLowerCase();
  if(topicA&&topicB&&topicA!==topicB)e.optionalMismatches.push("具体主题不同，需确认是否同一活动");
  else if(Boolean(topicA)!==Boolean(topicB))e.optionalMismatches.push("一方未填写具体主题，需确认是否同一活动");
  for (const [own,other] of [[c.a,c.b],[c.b,c.a]] as const) {
    const missing = (own.requiredPreferences ?? []).filter(v => !other.preferences?.includes(v));
    if (missing.length) { e.block=stop("H_PREFERENCE","不满足参与条件",`未满足明确条件：${missing.join("、")}`); return e; }
    if (own.levelRule && own.levelRule !== "any") {
      if (other.level == null) { e.block=stop("H_LEVEL_UNKNOWN","水平待补充","活动设置了水平限制，候选需声明水平"); return e; }
      const target=own.requiredLevel!;
      if ((own.levelRule === "at_least" && other.level < target) ||
          (own.levelRule === "similar" && Math.abs(other.level-target)>1)) {
        e.block=stop("H_LEVEL","不满足水平要求","候选水平不符合发起者明确设置的规则"); return e;
      }
    }
  }
  addIntent(e,c,30); addInterests(e,c,20);
  const common=intersect(c.a.preferences ?? [],c.b.preferences ?? []);
  e.reasons.push(reason("R_PREFERENCE","活动偏好",Math.min(20,common.length*10),
    common.length ? `相符偏好：${common.join("、")}` : "没有已确认的相同活动偏好"));
  if (!common.length && ((c.a.preferences?.length ?? 0)+(c.b.preferences?.length ?? 0)>0)) e.optionalMismatches.push("活动偏好没有明确交集");
  // 只在明确选择“相近”时奖励水平接近，绝不默认越相近越好。
  const levelMatched = [c.a,c.b].some(s=>s.levelRule && s.levelRule!=="any") && c.a.level != null && c.b.level != null;
  e.reasons.push(reason("R_LEVEL","可选水平条件",levelMatched ? 3 : 0,
    levelMatched ? "已通过明确设置的运动水平条件" : "没有使用默认的水平相似度排序"));
  addTime(e,c,15); addArea(e,c,10);
  return e;
}
