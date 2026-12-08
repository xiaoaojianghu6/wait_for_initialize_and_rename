/**
 * 楼名显示颗粒度：哪个名字在什么缩放级别才出现。
 *
 * 一屏塞满名字等于没有名字。这里按「类别 + 是否有名字」给每栋楼一个层级，
 * 层级对应固定的最小缩放级别（见 LABEL_MIN_ZOOM），地图上叠三层同名图层实现。
 * 规则本身放在 campus/labels.yaml，改规则不用改代码；
 * 这里只提供默认值和解析，保证 yaml 缺字段时地图仍然画得出来。
 */
import type { Category } from "@/map/category";

/**
 * 四档缩放阶梯：13 一进校园就看得到，15 走到附近，17 站在楼下，19 凑近看细节。
 * 加档只是为了名字冒出来时不要一大片一跳全出来。
 */
export const LABEL_STEPS = [13, 15, 17, 19] as const;

/** 层级：0 一进来就看得到，1 放大一些，2 走到楼下，3 凑很近 */
export type LabelTier = 0 | 1 | 2 | 3;

/** 最后一档：没名字的楼一律压在这里 */
export const LAST_TIER: LabelTier = 3;

export const LABEL_MIN_ZOOM: Record<LabelTier, number> = {
  0: LABEL_STEPS[0],
  1: LABEL_STEPS[1],
  2: LABEL_STEPS[2],
  3: LABEL_STEPS[3],
};

export type LabelsConfig = {
  /** 每个层级包含哪些类别 */
  tiers: Record<LabelTier, Category[]>;
  /** 单栋覆盖：楼名 → 层级（开发者模式里改的那栋用得上） */
  overrides: Record<string, LabelTier>;
};

/**
 * 默认规则：
 * - 13 级：教学楼、学院楼、图书馆医院这类公共设施，一进校园就有
 * - 15 级：食堂、宿舍、体育场馆，走到附近出现
 * - 17 级：教职工住宅（喻园、高层小区），走到楼下才需要
 * - 19 级：其他、以及所有没名字的楼
 */
export const DEFAULT_LABELS: LabelsConfig = {
  tiers: {
    0: ["teaching", "college", "public"],
    1: ["canteen", "dorm", "sports"],
    2: ["staff"],
    3: ["other"],
  },
  overrides: {},
};

const TIER_KEYS: LabelTier[] = [0, 1, 2, 3];

/** 把 labels.yaml 的松散结构收成强类型，缺什么用默认值补，非法值丢掉。 */
export function parseLabelsConfig(raw: unknown): LabelsConfig {
  const out: LabelsConfig = {
    tiers: {
      0: [...DEFAULT_LABELS.tiers[0]],
      1: [...DEFAULT_LABELS.tiers[1]],
      2: [...DEFAULT_LABELS.tiers[2]],
      3: [...DEFAULT_LABELS.tiers[3]],
    },
    overrides: {},
  };
  if (!raw || typeof raw !== "object") return out;
  const src = raw as { tiers?: unknown; overrides?: unknown };
  if (Array.isArray(src.tiers)) {
    const seen = new Set<Category>();
    const next: LabelsConfig["tiers"] = { 0: [], 1: [], 2: [], 3: [] };
    for (const t of src.tiers) {
      if (!t || typeof t !== "object") continue;
      const { zoom, categories } = t as { zoom?: unknown; categories?: unknown };
      const z = Number(zoom);
      if (!Number.isFinite(z) || !Array.isArray(categories)) continue;
      const tier = tierIndexForZoom(z);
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
      const z = Number(zoom);
      if (Number.isFinite(z)) out.overrides[name] = tierIndexForZoom(z);
    }
  }
  return out;
}

/**
 * 把 yaml 里写的缩放级别落到最近的阶梯档。
 * 14 会落到 15（"从 14 级开始显示"在新阶梯下就是第二档），旧的 14/16/18 覆盖值仍然能读。
 */
export function tierIndexForZoom(zoom: number): LabelTier {
  if (!Number.isFinite(zoom)) return 0;
  for (let i = 0; i < LABEL_STEPS.length; i++) {
    if (zoom <= LABEL_STEPS[i]) return i as LabelTier;
  }
  return LAST_TIER;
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
  if (!named) return LAST_TIER;
  for (const tier of TIER_KEYS) {
    if (cfg.tiers[tier].includes(category)) return tier;
  }
  return LAST_TIER;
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

/**
 * 同一档里谁先占位。
 *
 * 三个层级只解决「到了这个缩放级别才开始显示」，但同一档里往往同时有一二十个名字在抢位置，
 * `text-allow-overlap: false` 的规则是「谁先摆谁留下」，没有排序键时结果基本是随机的：
 * 一片宿舍楼里冒出来的可能是最角落那栋。这里给每栋楼算一个重要度，构建期写进
 * `properties.priority`，图层用 `symbol-sort-key` 按它排序——小的先摆，抢到的位置就稳。
 *
 * 打分依据（都能从数据本身拿到，不靠人工逐个标）：
 * - 有名字 > 没名字（没名字的连字都没有，谈不上竞争）
 * - 类别：教学楼、学院楼、食堂、宿舍、公共设施 > 体育 > 教职工住宅 > 其他
 * - 被标注过（有 tags/college/dorm/use）的更重要，说明它确实被使用
 * - 占地越大越重要（用外接多边形面积取对数，免得体育馆一个顶十个）
 */
export const CATEGORY_WEIGHT: Record<Category, number> = {
  teaching: 30,
  college: 26,
  canteen: 22,
  dorm: 20,
  public: 18,
  sports: 8,
  staff: 5,
  other: 0,
};

/** 多边形面积（平方米），经纬度按当前纬度做等距近似。只用来比较大小，不求精确。 */
export function ringAreaM2(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  const lat = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  const mPerLat = 110540;
  const mPerLng = 111320 * Math.cos((lat * Math.PI) / 180);
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * mPerLng * (y2 * mPerLat) - x2 * mPerLng * (y1 * mPerLat);
  }
  return Math.abs(sum / 2);
}

export function importanceScore(input: {
  name?: string | null;
  category: Category;
  hasTags?: boolean;
  areaM2?: number;
}): number {
  const named = Boolean(input.name && input.name.trim());
  const area = Math.max(0, input.areaM2 ?? 0);
  const size = Math.min(30, Math.log10(area + 1) * 6);
  return (
    (named ? 45 : 0) +
    (CATEGORY_WEIGHT[input.category] ?? 0) +
    (input.hasTags ? 8 : 0) +
    size
  );
}

/**
 * 写进 `properties.priority` 的排序键：**越小越先摆**。
 * MapLibre 的 `symbol-sort-key` 升序摆放，先摆的留下，所以这里把分数反过来。
 */
export function priorityFor(input: {
  name?: string | null;
  category: Category;
  hasTags?: boolean;
  areaM2?: number;
}): number {
  // 放大到 100 倍：得分差一丁点也能分出先后，避免一大堆楼并列、最后又退回源数据顺序
  return 10000 - Math.round(importanceScore(input) * 100);
}
