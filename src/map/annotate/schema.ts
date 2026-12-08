/**
 * 标注：人对地点或路段补充的信息。
 *
 * OSM 给的是「这里有栋楼」，标注给的是「这栋楼北门是入口」「这个棚是车棚，
 * 有 40 个位」。前者通用，后者只有校内的人知道——这就是数据精细化的来源。
 *
 * 标注和 OSM 数据分开存：OSM 是只读的底子，标注是我们自己的增量，
 * 可以随时改、可以删、不会污染原始数据。
 */

export type AnnotationTarget =
  | { kind: "point"; lng: number; lat: number }
  | { kind: "building"; ref: string }
  | { kind: "way"; ref: string };

export type Annotation = {
  id: string;
  target: AnnotationTarget;
  /** 类别。见 DEFAULT_CATEGORIES，也允许自定义字符串 */
  category: string;
  name: string;
  /** 扩展属性。不同类别关心的字段不一样，不写死字段表 */
  attrs: Record<string, string | number | boolean>;
  note?: string;
  /** 标注人。MVP 是站内自报的身份，接了统一认证后换成真实身份 */
  author: string;
  createdAt: string;
  /** 别人点过「这里对」的人数。达到阈值可以自动转正 */
  confirmations: number;
};

/** 默认类别。用户可以在界面上选，也可以自己输入新的 */
export const DEFAULT_CATEGORIES = [
  "车棚",
  "充电桩",
  "快递点",
  "食堂窗口",
  "楼栋入口",
  "校车站点",
  "打印店",
  "超市",
  "无障碍通道",
  "自习室",
] as const;

export function isValidCategory(c: string): boolean {
  return c.trim().length > 0 && c.trim().length <= 20;
}

export function validate(input: Partial<Annotation>): string | null {
  if (!input.target) return "缺少标注位置";
  if (!input.category || !isValidCategory(input.category)) return "类别不能为空";
  if (!input.name?.trim()) return "名称不能为空";
  if (input.name.trim().length > 40) return "名称不超过 40 字";
  if (input.note && input.note.length > 200) return "备注不超过 200 字";
  return null;
}
