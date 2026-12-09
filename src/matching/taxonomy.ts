/** 集中标签表：ID 稳定，名称/别名可调整；兴趣、角色、技能互不替代。 */
export type TagKind = "domain" | "direction" | "interest" | "role" | "skill";
export type Taxon = { id: string; label: string; kind: TagKind; parentId?: string; aliases?: string[] };
const t = (kind: TagKind, key: string, label: string, parentId?: string, aliases?: string[]): Taxon =>
  ({ id: `${kind}:${key}`, kind, label, parentId, aliases });
export const TAXONOMY: Taxon[] = [
  t("domain","engineering","工程与制造"), t("domain","computing","计算机与信息技术"),
  t("domain","electronics","电子与自动化"), t("domain","sports","体育与运动"),
  t("domain","arts","文化与艺术"), t("domain","research","学术与科研"),
  t("domain","public","社会实践与公益"), t("domain","life","生活与兴趣"),
  t("direction","robotics","机器人","domain:engineering"),
  t("direction","mechanical","机械设计","domain:engineering"),
  t("direction","software","软件开发","domain:computing"),
  t("direction","embedded","嵌入式","domain:electronics"),
  t("direction","photography","摄影方向","domain:arts"),
  t("direction","music","音乐方向","domain:arts"),
  t("direction","badminton","羽毛球方向","domain:sports"),
  t("direction","basketball","篮球方向","domain:sports"),
  t("interest","badminton","羽毛球","domain:sports"),
  t("interest","basketball","篮球","domain:sports"),
  t("interest","table-tennis","乒乓球","domain:sports"),
  t("interest","running","跑步","domain:sports"),
  t("interest","football","足球","domain:sports"),
  t("interest","movie","电影","domain:arts",["看电影"]),
  t("interest","music","音乐","domain:arts"), t("interest","photography","摄影","domain:arts"),
  t("interest","anime","动漫","domain:arts"), t("interest","dance","舞蹈","domain:arts"),
  t("interest","meal","约饭","domain:life"), t("interest","study","自习","domain:life"),
  t("interest","board-games","桌游","domain:life"), t("interest","club","社团","domain:life"),
  t("interest","volunteer","志愿活动","domain:public",["公益","志愿者"]),
  t("interest","contest","竞赛","domain:research"), t("interest","research","科研","domain:research"),
  t("interest","lecture","讲座","domain:research"), t("interest","robotics","机器人","domain:engineering"),
  t("role","member","普通成员"), t("role","designer","宣传设计"),
  t("role","photographer","摄影"), t("role","writer","文案"),
  t("role","organizer","活动组织"), t("role","software","软件开发"),
  t("role","backend","后端开发"), t("role","mechanical","机械结构"),
  t("role","embedded","嵌入式开发"), t("role","ros","ROS2 开发"),
  t("skill","graphic-design","平面设计","domain:arts",["设计","宣传设计"]),
  t("skill","photography","摄影","domain:arts"),
  t("skill","video","视频拍摄","domain:arts"), t("skill","editing","后期处理","domain:arts"),
  t("skill","copywriting","文案","domain:arts"),
  t("skill","planning","活动策划","domain:public"), t("skill","coordination","组织协调","domain:public"),
  t("skill","mechanical-design","机械结构设计","domain:engineering",["机械设计"]),
  t("skill","ros2","ROS2","domain:computing",["ros 2","ros-2"]),
  t("skill","cpp","C++","domain:computing",["cpp","c＋＋"]),
  t("skill","python","Python","domain:computing"),
  t("skill","backend","后端开发","domain:computing"),
  t("skill","opencv","OpenCV","domain:computing"),
  t("skill","stm32","STM32","domain:electronics"),
  t("skill","integration","系统集成","domain:engineering"),
];
const keyOf = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
export function normalizeTag(value: string, kind: TagKind): string {
  const key = keyOf(value);
  const found = TAXONOMY.find(t => t.kind === kind &&
    [t.id, t.label, ...(t.aliases ?? [])].some(v => keyOf(v) === key));
  if (found) return found.id;
  const prefix = `custom:${kind}:`;
  let label = value.trim();
  if (value.startsWith(prefix)) {
    try { label = decodeURIComponent(value.slice(prefix.length)); } catch { throw new Error("自定义标签格式不对"); }
  } else if (value.includes(":")) {
    throw new Error(`标签不是有效的${kind}分类`);
  }
  if (!label || label.length > 40) throw new Error("自定义标签须为 1–40 字");
  const known = TAXONOMY.find(t => t.kind === kind &&
    [t.id,t.label,...(t.aliases ?? [])].some(v => keyOf(v) === keyOf(label)));
  if (known) return known.id;
  return prefix + encodeURIComponent(keyOf(label));
}
export function normalizeTags(raw: unknown, kind: TagKind): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 20 || raw.some(v => typeof v !== "string"))
    throw new Error("每类标签最多 20 个，须为文字数组");
  return [...new Set(raw.map(v => normalizeTag(v, kind)))];
}
export function tagLabel(id: string): string {
  const found = TAXONOMY.find(t => t.id === id);
  if (found) return found.label;
  if (id.startsWith("custom:")) {
    try { return decodeURIComponent(id.split(":").slice(2).join(":")); } catch { return "未知标签"; }
  }
  return id;
}
export const SKILL_LEVEL_LABEL = { 1: "学习中", 2: "能独立完成", 3: "有项目实践" } as const;
