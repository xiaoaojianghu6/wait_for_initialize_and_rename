/**
 * 楼名显示颗粒度：哪个名字在什么缩放级别才出现。
 *
 * 一屏塞满名字等于没有名字。这里按「类别 + 是否有名字」给每栋楼一个层级，
 * 层级对应固定的最小缩放级别（见 LABEL_MIN_ZOOM），地图上叠三层同名图层实现。
 * 规则本身放在 campus/labels.yaml，改规则不用改代码；
 * 这里只提供默认值和解析，保证 yaml 缺字段时地图仍然画得出来。
 */
import type { Category } from "@/map/category";

/** 层级：0 一进来就看得到，1 放大一些，2 要凑很近 */
export type LabelTier = 0 | 1 | 2;

export const LABEL_MIN_ZOOM: Record<LabelTier, number> = { 0: 14, 1: 16, 2: 18 };

export type LabelsConfig = {
  /** 每个层级包含哪些类别 */
  tiers: Record<LabelTier, Category[]>;
  /** 单栋覆盖：楼名 → 层级（开发者模式里改的那栋用得上） */
  overrides: Record<string, LabelTier>;
};

/**
 * 默认规则：
 * - 主要建筑（教学、学院、食堂、公共、宿舍）一进来就看得到
 * - 体育与教职工住宅（喻园、高层小区）放大一点再出现
 * - 其他、无名的一律压到最后
 */
export const DEFAULT_LABELS: LabelsConfig = {
  tiers: {
    0: ["teaching", "college", "canteen", "public", "dorm"],
    1: ["sports", "staff"],
    2: ["other"],
  },
  overrides: {},
};

const TIER_KEYS: LabelTier[] = [0, 1, 2];

/** 把 labels.yaml 的松散结构收成强类型，缺什么用默认值补，非法值丢掉。 */
export function parseLabelsConfig(raw: unknown): LabelsConfig {
  const out: LabelsConfig = {
    tiers: { 0: [...DEFAULT_LABELS.tiers[0]], 1: [...DEFAULT_LABELS.tiers[1]], 2: [...DEFAULT_LABELS.tiers[2]] },
    overrides: {},
  };
  if (!raw || typeof raw !== "object") return out;
  const src = raw as { tiers?: unknown; overrides?: unknown };
  if (Array.isArray(src.tiers)) {
    const seen = new Set<Category>();
    const next: LabelsConfig["tiers"] = { 0: [], 1: [], 2: [] };
    for (const t of src.tiers) {
      if (!t || typeof t !== "object") continue;
      const { zoom, categories } = t as { zoom?: unknown; categories?: unknown };
      const tier = zoomToTier(Number(zoom));
      if (tier === null || !Array.isArray(categories)) continue;
      for (const c of categories) {
        if (typeof c !== "string" || seen.has(c as Category)) continue;
        seen.add(c as Category);
        next[tier].push(c as Category);
      }
    }
    // yaml 里没提到的类别沿用默认层级，不然会把它们漏成不显示
    for (const tier of TIER_KEYS) {
      for (const c of DEFAULT_LABELS.tiers[tier]) {
        if (!seen.has(c)) {
          next[tier].push(c);
          seen.add(c);
        }
      }
    }
    out.tiers = next;
  }
  if (src.overrides && typeof src.overrides === "object") {
    for (const [name, zoom] of Object.entries(src.overrides as Record<string, unknown>)) {
      const tier = zoomToTier(Number(zoom));
      if (tier !== null) out.overrides[name] = tier;
    }
  }
  return out;
}

function zoomToTier(zoom: number): LabelTier | null {
  if (!Number.isFinite(zoom)) return null;
  if (zoom <= LABEL_MIN_ZOOM[0]) return 0;
  if (zoom <= LABEL_MIN_ZOOM[1]) return 1;
  return 2;
}

/**
 * 一栋楼的名字该在哪一层出现。
 * 优先级：单栋覆盖 > 无名建筑一律最后 > 类别所在层级。
 */
export function labelTierFor(
  category: Category,
  named: boolean,
  cfg: LabelsConfig = DEFAULT_LABELS,
): LabelTier {
  if (!named) return 2;
  for (const tier of TIER_KEYS) {
    if (cfg.tiers[tier].includes(category)) return tier;
  }
  return 2;
}

/** 带单栋覆盖的版本，构建期用它写 properties.labelTier。 */
export function tierForBuilding(
  name: string | null | undefined,
  category: Category,
  cfg: LabelsConfig = DEFAULT_LABELS,
): LabelTier {
  const named = Boolean(name && name.trim());
  if (named) {
    const o = cfg.overrides[name!];
    if (o !== undefined) return o;
  }
  return labelTierFor(category, named, cfg);
}

/**
 * 一片同名建筑里选哪一栋负责显示名字：取离这一片重心最近的那栋。
 * 全片共用一个名字时，只有它画字，其余不画，免得十几个楼名糊在一起。
 */
export function pickGroupOwner(centroids: [number, number][]): number {
  if (!centroids.length) return -1;
  const cx = centroids.reduce((a, c) => a + c[0], 0) / centroids.length;
  const cy = centroids.reduce((a, c) => a + c[1], 0) / centroids.length;
  let owner = 0;
  let best = Infinity;
  centroids.forEach((c, i) => {
    const d = (c[0] - cx) ** 2 + (c[1] - cy) ** 2;
    if (d < best) {
      best = d;
      owner = i;
    }
  });
  return owner;
}
