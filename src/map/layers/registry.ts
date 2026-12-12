/**
 * 图层注册表。
 *
 * 地图上画什么由这里声明，不写死在组件里。加图层、调样式、开关默认可见性
 * 都只改这张表，UI 不用动。这是「界面可自定义扩展」的基础。
 *
 * 颜色一律从 design/tokens 派生（src/styles/tokens.ts），不在这里写色值。
 */
import type { LayerSpecification } from "maplibre-gl";
import { colors } from "@/styles/tokens";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  POI_CATEGORIES,
  POI_LABELS,
  type Category,
  type PoiCategory,
} from "@/map/category";
import { buildingFillFilter } from "./filters";
import { LABEL_STEPS } from "@/map/labels";

export type LayerGroup = "campus" | "annotation" | "route";

export type LayerSpec = {
  id: string;
  /** 图层面板里显示的名字 */
  label: string;
  group: LayerGroup;
  /** 默认是否显示。用户可以在图层面板里改 */
  defaultVisible: boolean;
  /** GeoJSON 数据地址。数据由 API 提供，不打进前端包 */
  dataUrl: string;
  layers: LayerSpecification[];
};

/** 分类 → 令牌色。图例和上色共用这一份映射。 */
export const CATEGORY_COLORS: Record<Category, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c, colors[`cat_${c}` as keyof typeof colors]]),
) as Record<Category, string>;

/** 分类 → 描边令牌色。填色交代类别、描边负责把楼的轮廓钉出来。 */
export const CATEGORY_LINES: Record<Category, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c, colors[`cat_${c}_line` as keyof typeof colors]]),
) as Record<Category, string>;

/** 按 category 属性取填色的 MapLibre 表达式，未命中归 other。 */
const categoryColorExpr = [
  "match",
  ["get", "category"],
  ...CATEGORIES.flatMap((c) => [c, CATEGORY_COLORS[c]]),
  CATEGORY_COLORS.other,
] as unknown as string;

/** 按 category 属性取描边色的表达式 */
const categoryLineExpr = [
  "match",
  ["get", "category"],
  ...CATEGORIES.flatMap((c) => [c, CATEGORY_LINES[c]]),
  CATEGORY_LINES.other,
] as unknown as string;

/**
 * POI 点色：自带一套中饱和小圆，和建筑填色分开。
 * 建筑是背景板（低饱和大面积），生活点是「要找的东西」（中饱和 + 白环 + 小面积），
 * 之前的毛病是建筑淡得糊成一片、一个充电桩用主蓝反而最扎眼——这里把两者的层级反过来。
 */
export const POI_COLORS: Record<PoiCategory, string> = {
  canteen: colors.poi_canteen,
  shop: colors.poi_shop,
  parcel: colors.poi_parcel,
  print: colors.poi_print,
  charging: colors.poi_charging,
  parking: colors.poi_parking,
  gate: colors.poi_gate,
  entrance: colors.poi_entrance,
  other: colors.poi_other,
};

const poiColorExpr = [
  "match",
  ["get", "category"],
  ...POI_CATEGORIES.flatMap((c) => [c, POI_COLORS[c]]),
  POI_COLORS.other,
] as unknown as string;

/**
 * 楼名四层：同一份建筑数据，按 labelTier 分成四个 symbol 图层，
 * 分别在 13 / 15 / 17 / 19 级开始显示（阶梯见 src/map/labels.ts 的 LABEL_STEPS，
 * 类别怎么分档在 campus/labels.yaml）。名字密度靠这两处控制。
 */
const LABEL_TIERS = LABEL_STEPS;

const LABEL_LAYERS: LayerSpecification[] = LABEL_TIERS.map((minzoom, tier) => ({
  id: tier === 0 ? "buildings-label" : `buildings-label-${tier}`,
  type: "symbol",
  source: "buildings",
  minzoom,
  filter: ["==", ["get", "labelTier"], tier] as never,
  layout: {
    // 入了群组的楼显示群组名（labelName），没有就用自己的名字
    "text-field": ["coalesce", ["get", "labelName"], ["get", "name"], ""] as never,
    "text-font": ["Noto Sans Regular"],
    "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10, 18, 14] as never,
    "text-max-width": 8,
    "text-allow-overlap": false,
    // 同一档里谁先占位：priority 小的先摆（构建期按类别、有没有名字、有没有标注、体量算出来）
    "symbol-sort-key": ["get", "priority"] as never,
  },
  paint: {
    "text-color": colors.text,
    "text-halo-color": colors.primary_fg,
    "text-halo-width": 1.6,
    "text-opacity": 0.85,
  },
})) as LayerSpecification[];

/** 校园图层。数据来自 campus/*.json，由 scripts/build-campus.ts 生成 */
export const CAMPUS_LAYERS: LayerSpec[] = [
  {
    id: "buildings",
    label: "建筑与楼名",
    group: "campus",
    defaultVisible: true,
    dataUrl: "/api/buildings",
    layers: [
      {
        id: "buildings-ground",
        type: "fill",
        source: "buildings",
        filter: ["==", ["get", "area"], "ground"],
        paint: {
          // 球场、跑道这类铺装地面：淡绿，和楼区分开
          "fill-color": CATEGORY_COLORS.sports,
          "fill-opacity": 0.9,
          "fill-antialias": false,
        },
      },
      {
        id: "buildings-fill",
        type: "fill",
        source: "buildings",
        // 校园轮廓从填色里排除，具体条件见 filters.ts
        filter: buildingFillFilter(null) as never,
        paint: {
          // 按原有八类取温暖砂岩、灰绿与陶土色，不改变建筑几何或分类。
          "fill-color": categoryColorExpr as never,
          "fill-opacity": 1,
          "fill-antialias": false,
        },
      },
      {
        id: "buildings-outline",
        type: "line",
        source: "buildings",
        layout: { "line-cap": "butt", "line-join": "miter" },
        paint: {
          // 描边不只是勾线：浅色填充靠这条线把楼的轮廓钉出来，白楼才不会糊在底图上
          "line-color": categoryLineExpr as never,
          "line-opacity": 1,
          "line-width": ["step", ["zoom"], 1, 15, 2, 18, 3],
        },
      },
      // 楼名分四层画：labelTier 由 campus/labels.yaml 决定，13 / 15 / 17 / 19 级依次出现。
      // 一个 symbol 图层没法按 zoom 做数据驱动过滤，所以同一份数据叠四层。
      ...LABEL_LAYERS,
    ],
  },
  {
    id: "ways",
    label: "路网",
    group: "campus",
    defaultVisible: true,
    dataUrl: "/api/ways",
    layers: [
      {
        id: "ways-ride",
        type: "line",
        source: "ways",
        filter: ["==", ["get", "ride"], true],
        layout: { "line-cap": "butt", "line-join": "bevel" },
        paint: {
          // 骑行可走的路：实线
          "line-color": colors.map_road_ride,
          "line-width": ["step", ["zoom"], 2, 17, 4, 19, 6],
          "line-opacity": 1,
        },
      },
      {
        id: "ways-foot",
        type: "line",
        source: "ways",
        filter: ["==", ["get", "ride"], false],
        layout: { "line-cap": "butt", "line-join": "bevel" },
        paint: {
          // 只能步行的：虚线。一眼能看出哪里骑车过不去
          "line-color": colors.map_road_foot,
          "line-width": ["step", ["zoom"], 2, 17, 3, 19, 4],
          "line-opacity": 1,
          "line-dasharray": [2, 2],
        },
      },
    ],
  },
  {
    id: "bus",
    label: "校车线路",
    group: "campus",
    // 默认不画：只有出行方式切到「校车」时才亮出来，平时地铁般的线条是噪音
    defaultVisible: false,
    dataUrl: "/api/bus",
    layers: [
      {
        id: "bus-line",
        type: "line",
        source: "bus",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["coalesce", ["get", "color"], colors.primary] as never,
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 2, 17, 4, 19, 6],
          "line-opacity": 0.85,
        },
      },
      {
        id: "bus-stop",
        type: "circle",
        source: "bus",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 3, 17, 5, 19, 7],
          "circle-color": colors.primary_fg,
          "circle-stroke-color": colors.text,
          "circle-stroke-width": 1.5,
        },
      },
      {
        id: "bus-stop-label",
        type: "symbol",
        source: "bus",
        minzoom: 15,
        filter: ["==", ["geometry-type"], "Point"],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": colors.text,
          "text-halo-color": colors.surface,
          "text-halo-width": 1.4,
        },
      },
    ],
  },
  {
    id: "pois",
    label: "生活点（充电/快递/校车/打印）",
    group: "campus",
    defaultVisible: true,
    dataUrl: "/api/places/all",
    layers: [
      {
        id: "pois-circle",
        type: "circle",
        source: "pois",
        // 只画 POI 类别，建筑和道路不进这层
        filter: [
          "all",
          ["in", ["get", "category"], ["literal", [...POI_CATEGORIES]]],
          // 和楼同名的点不再画：楼本身已经把这件事说清楚了，多一个点看着像重复数据
          ["!", ["has", "dupOfBuilding"]],
        ] as never,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 2.6, 17, 4.6, 19, 6.6],
          "circle-color": poiColorExpr as never,
          "circle-stroke-color": colors.map_label,
          "circle-stroke-width": 1,
          "circle-opacity": 0.92,
        },
      },
      {
        id: "pois-label",
        type: "symbol",
        source: "pois",
        minzoom: 16,
        filter: [
          "all",
          ["in", ["get", "category"], ["literal", [...POI_CATEGORIES]]],
          // 和楼同名的点不再画：楼本身已经把这件事说清楚了，多一个点看着像重复数据
          ["!", ["has", "dupOfBuilding"]],
        ] as never,
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "text-allow-overlap": false,
          // 生活点之间也排个先后：找车/充电/快递这类高频需求先占位，校门与其它垫底
          "symbol-sort-key": [
            "match",
            ["get", "category"],
            "charging", 7000,
            "parcel", 7100,
            "canteen", 7200,
            "shop", 7300,
            "print", 7500,
            "parking", 7600,
            "entrance", 7800,
            8000,
          ] as never,
        },
        paint: {
          "text-color": colors.text,
          "text-halo-color": colors.primary_fg,
          "text-halo-width": 1.6,
        },
      },
    ],
  },
  {
    id: "events",
    label: "活动与热帖",
    group: "campus",
    defaultVisible: true,
    dataUrl: "/api/events",
    layers: [
      {
        id: "events-halo",
        type: "circle",
        source: "events",
        paint: {
          // 正在发生的给一圈淡光晕：强色只在小面积上出现，不铺满屏
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 9, 17, 16],
          "circle-color": [
            "match",
            ["get", "status"],
            "live", colors.act_live,
            "soon", colors.act_soon,
            "later", colors.primary,
            "done", colors.act_past,
            colors.act_none,
          ] as never,
          "circle-opacity": [
            "match",
            ["get", "status"],
            "live", 0.22,
            "soon", 0.14,
            0.06,
          ] as never,
        },
      },
      {
        id: "events-circle",
        type: "circle",
        source: "events",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 4.5, 17, 7.5, 19, 9],
          "circle-color": [
            "match",
            ["get", "status"],
            "live", colors.act_live,
            "soon", colors.act_soon,
            "later", colors.primary,
            "done", colors.act_past,
            colors.act_none,
          ] as never,
          "circle-stroke-color": colors.primary_fg,
          "circle-stroke-width": 2,
          "circle-opacity": 0.95,
        },
      },
      {
        id: "events-label",
        type: "symbol",
        source: "events",
        minzoom: 15,
        layout: {
          "text-field": ["get", "title"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.4],
          "text-anchor": "top",
          "text-max-width": 7,
          "text-allow-overlap": false,
          // 正在发生的先占位，然后是快开始的
          "symbol-sort-key": [
            "match",
            ["get", "status"],
            "live", 1000,
            "soon", 2000,
            "later", 3000,
            "unknown", 4000,
            5000,
          ] as never,
        },
        paint: {
          "text-color": colors.text,
          "text-halo-color": colors.primary_fg,
          "text-halo-width": 1.8,
        },
      },
    ],
  },
  {
    id: "groups",
    label: "群组名",
    group: "campus",
    defaultVisible: true,
    dataUrl: "/api/group-labels",
    layers: [
      {
        id: "groups-label",
        type: "symbol",
        source: "groups",
        minzoom: 14,
        layout: {
          // 一个点就是一个群组名，点落在这一片楼的几何中心
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 14, 11, 18, 15] as never,
          "text-max-width": 8,
          "text-allow-overlap": false,
          "symbol-sort-key": ["get", "priority"] as never,
        },
        paint: {
          "text-color": colors.text,
          "text-halo-color": colors.primary_fg,
          "text-halo-width": 1.8,
          "text-opacity": 0.9,
        },
      },
    ],
  },
];

/**
 * 路线图层不算「可开关的图层」，它只在算出路之后有内容。
 * 单独放是因为它要盖在所有校园图层上面，顺序不能被面板打乱。
 */
export const ROUTE_LAYERS: LayerSpecification[] = [
  {
    id: "route-casing",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": colors.primary_fg, "line-width": 9, "line-opacity": 0.9 },
  },
  {
    id: "route-line",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": colors.primary, "line-width": 5 },
  },
];

export function allLayers(): LayerSpec[] {
  return CAMPUS_LAYERS;
}

export { CATEGORY_LABELS, POI_LABELS };
