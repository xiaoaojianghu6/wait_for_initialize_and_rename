import type { ExpressionSpecification, FilterSpecification } from "maplibre-gl";
import type { ArtPoiCategory } from "./asset-registry";

export type PoiArtProperties = { category?: unknown; kind?: unknown; name?: unknown };
type Condition = { expression: ExpressionSpecification; matches: (properties: PoiArtProperties) => boolean };
const value = (properties: PoiArtProperties, field: keyof PoiArtProperties) => String(properties[field] ?? "");
const fieldValue = (field: keyof PoiArtProperties): ExpressionSpecification => ["to-string", ["coalesce", ["get", field], ""]];
function oneOf(field: keyof PoiArtProperties, values: readonly string[]): Condition {
  return {
    expression: ["in", fieldValue(field), ["literal", [...values]]],
    matches: (properties) => values.includes(value(properties, field)),
  };
}
function contains(field: keyof PoiArtProperties, fragments: readonly string[]): Condition {
  return {
    expression: ["any", ...fragments.map((fragment) => ["in", fragment, fieldValue(field)])] as ExpressionSpecification,
    matches: (properties) => fragments.some((fragment) => value(properties, field).includes(fragment)),
  };
}
function any(...conditions: Condition[]): Condition {
  return { expression: ["any", ...conditions.map((condition) => condition.expression)], matches: (p) => conditions.some((condition) => condition.matches(p)) };
}
function all(...conditions: Condition[]): Condition {
  return { expression: ["all", ...conditions.map((condition) => condition.expression)], matches: (p) => conditions.every((condition) => condition.matches(p)) };
}
function not(condition: Condition): Condition {
  return { expression: ["!", condition.expression], matches: (p) => !condition.matches(p) };
}

/** Ordered by specific facility evidence, before broad and occasionally noisy campus categories. */
export const POI_ART_RULES: readonly { category: ArtPoiCategory; condition: Condition; evidence: string }[] = [
  { category: "print", condition: any(oneOf("category", ["print"]), oneOf("kind", ["print", "copyshop"])), evidence: "category=print 或 kind=print/copyshop；不把快递店名中的「印务旁」当成打印店。" },
  { category: "charging", condition: any(oneOf("category", ["charging"]), oneOf("kind", ["charging", "charging_station"])), evidence: "已有 charging 分类/设施；不从普通停车场推断充电。" },
  { category: "bike", condition: oneOf("kind", ["bicycle_parking"]), evidence: "kind=bicycle_parking；普通 parking、公交站不匹配。" },
  { category: "service", condition: any(
    oneOf("category", ["parcel"]),
    oneOf("kind", ["parcel", "parcel_locker", "post_office", "bank", "atm", "bicycle_repair_station"]),
    contains("name", ["生活服务", "学生服务中心", "师生服务中心", "校园卡服务中心", "营业厅"]),
  ), evidence: "快递、邮局、银行、维修设施，或明确命名的学生/师生/校园卡服务中心、营业厅。" },
  { category: "tea", condition: any(oneOf("kind", ["cafe", "tea", "coffee"]), contains("name", ["咖啡", "茶饮", "奶茶"])), evidence: "kind=cafe/tea/coffee 或已有店名明确含咖啡、茶饮、奶茶；不把所有餐饮或商店归茶咖。" },
  { category: "study", condition: any(
    oneOf("kind", ["library", "study"]), oneOf("category", ["teaching"]),
    all(oneOf("category", ["public"]), contains("name", ["图书馆", "自习室", "学习空间"])),
  ), evidence: "图书馆、已标教学楼、明确命名的公共学习空间；不把所有 public 归学习。" },
  { category: "sport", condition: all(oneOf("category", ["sports"]), not(contains("name", ["仓库"]))), evidence: "现有 sports 场馆/场地分类，排除体育部仓库。" },
  { category: "food", condition: all(
    any(oneOf("category", ["canteen"]), oneOf("kind", ["restaurant", "fast_food"])),
    not(oneOf("kind", ["bank", "marketplace", "cafe"])),
    not(contains("name", ["超市", "活动中心", "营业厅", "仓库"])),
  ), evidence: "餐饮或食堂，排除原数据误归 canteen 的银行、集贸市场、超市、活动中心与营业厅。" },
];

/** Visual classification only: source features, IDs, categories and coordinates are unchanged. */
export function poiArtCategory(properties: PoiArtProperties): ArtPoiCategory | null {
  return POI_ART_RULES.find((rule) => rule.condition.matches(properties))?.category ?? null;
}

/** Use the same ordered rules in JS and MapLibre, so overlapping descriptions get one category. */
export function poiCategoryFilterExpression(category: ArtPoiCategory): FilterSpecification {
  const index = POI_ART_RULES.findIndex((rule) => rule.category === category);
  return ["all", POI_ART_RULES[index].condition.expression,
    ...POI_ART_RULES.slice(0, index).map((rule): ExpressionSpecification => ["!", rule.condition.expression]),
  ];
}

/** Existing named campus destinations, never newly invented locations or index-based bindings. */
export const IMPORTANT_POI_NAMES = [
  "主校区图书馆", "东校区图书馆", "东九教学楼", "西十二楼", "光谷体育馆", "韵苑体育馆",
  "韵苑学生食堂", "百惠园食堂", "东一食堂", "东三食堂", "同济堂", "同味堂", "同畅堂", "同福堂",
] as const;
export const IMPORTANT_POI_FILTER: FilterSpecification = ["in", fieldValue("name"), ["literal", [...IMPORTANT_POI_NAMES]]];
export const POI_DETAIL_ZOOM = 16;

/** MapLibre supports zoom-step filters; no invisible zero-size icons consume collision space. */
export const POI_PROGRESSIVE_FILTER: FilterSpecification = ["step", ["zoom"], IMPORTANT_POI_FILTER, POI_DETAIL_ZOOM, true] as FilterSpecification;
