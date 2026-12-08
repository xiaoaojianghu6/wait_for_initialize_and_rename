/**
 * 条目：一条带时空约束的供需。
 *
 * 场馆转让、失物、代取、组队、凑局、社团招新，全都是同一件事：
 * 「谁、在什么时间、什么地点、能提供什么或需要什么」。场景只是条目的类型，
 * 匹配规则各场景自己写——统一的是结构，不是打分。
 */

export type Side = "supply" | "demand";

export type ItemState = "open" | "matched" | "handed_off" | "expired";

export type Item = {
  id: string;
  /** 场景 key，见 src/matching/scenes/ */
  scene: string;
  side: Side;
  /** 时间窗，ISO 8601。匹配时要求重叠 */
  whenStart: string;
  whenEnd: string;
  /** 指向地点实体。归一化失败为 null，并标记 reachState */
  placeId: number | null;
  placeName: string;
  /** known 才能算真实可达性；unknown 时匹配结果要明说「可达性未知」 */
  reachState: "known" | "unknown";
  /**
   * 选项式字段：从受控词表里选的，走规则匹配。
   * 键是字段名，值是词表里的选项。
   */
  choices: Record<string, string>;
  /**
   * 自由文本字段：用户自己输入的，走语义匹配。
   * 绝不参与规则匹配——把它映射成选项再匹配是制造假精确。
   */
  freeform: Record<string, string>;
  /** 场景特定的结构化数据 */
  payload: Record<string, string | number | boolean>;
  /** 联系方式。平台拿不到对方联系方式，只能由用户自己填 */
  contact: string;
  state: ItemState;
  owner: string;
  createdAt: string;
};

export function validateItem(input: Partial<Item>): string | null {
  if (!input.scene) return "缺少场景";
  if (input.side !== "supply" && input.side !== "demand") return "side 必须是 supply 或 demand";
  if (!input.whenStart || !input.whenEnd) return "缺少时间窗";
  if (new Date(input.whenEnd) <= new Date(input.whenStart)) return "结束时间必须晚于开始时间";
  if (!input.owner?.trim()) return "缺少发布人";
  if (input.contact && input.contact.length > 60) return "联系方式不超过 60 字";
  return null;
}
