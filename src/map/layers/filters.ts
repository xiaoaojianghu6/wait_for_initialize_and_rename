/**
 * 图层过滤表达式集中在这里，只为一件事：别再让「整座校园的轮廓」被当成楼。
 *
 * relation/10717498 是华科的行政边界多边形，OSM 里带着 name=华中科技大学。
 * 它和楼在同一个 buildings 源里，一旦被 fill 着色就会把整个校园盖成一片底色
 * （曾经整张图变成学院紫）。所以凡是按类别过滤的分支都必须带上这条排除。
 */
import type { Category } from "@/map/category";

/** 校园轮廓要素的 id，别给它上色、也别给它挂楼名 */
export const CAMPUS_OUTLINE_ID = "relation/10717498";

/** 排除校园轮廓；其它条件都是对它的「与」 */
export const NOT_OUTLINE = ["!=", ["get", "id"], CAMPUS_OUTLINE_ID] as const;

const notGround = ["!=", ["get", "area"], "ground"] as const;

/** 楼体填色：铺装地面不填，校园轮廓永不填 */
export function buildingFillFilter(cat: Category | null): unknown {
  return cat
    ? ["all", notGround, NOT_OUTLINE, ["==", ["get", "category"], cat]]
    : ["all", notGround, NOT_OUTLINE];
}

/** 楼体描边：同一条排除，否则筛到学院时整校轮廓的边会跳出来 */
export function buildingOutlineFilter(cat: Category | null): unknown {
  return cat ? ["all", NOT_OUTLINE, ["==", ["get", "category"], cat]] : [...NOT_OUTLINE];
}

/** 楼名：层级与分类两个条件都要带上 */
export function buildingLabelFilter(tier: number, cat: Category | null): unknown {
  const tierCond = ["==", ["get", "labelTier"], tier];
  return cat
    ? ["all", NOT_OUTLINE, tierCond, ["==", ["get", "category"], cat]]
    : ["all", NOT_OUTLINE, tierCond];
}

/** 只有没名字的楼：给「一趟趟补名字」用，直接把有名字的楼过滤掉 */
export const UNNAMED_ONLY = ["==", ["coalesce", ["get", "name"], ""], ""] as const;

/** 把任意条件与「只看无名楼」合起来；关闭时原样返回 */
export function withUnnamedOnly(base: unknown, onlyUnnamed: boolean): unknown {
  if (!onlyUnnamed) return base;
  return Array.isArray(base) ? ["all", ...base.slice(1), UNNAMED_ONLY] : ["all", base, UNNAMED_ONLY];
}

/** 铺装地面（球场跑道）：只在「全部」或「体育」时显示 */
export function groundFilter(cat: Category | null): unknown {
  return cat && cat !== "sports"
    ? ["==", ["get", "category"], "__none__"]
    : ["==", ["get", "area"], "ground"];
}
