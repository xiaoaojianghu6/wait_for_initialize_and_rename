/**
 * 图层注册表。
 *
 * 地图上画什么由这里声明，不写死在组件里。加图层、调样式、开关默认可见性
 * 都只改这张表，UI 不用动。这是「界面可自定义扩展」的基础。
 */
import type { LayerSpecification } from "maplibre-gl";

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
          "fill-color": "#E8F0E4",
          "fill-opacity": 0.9,
        },
      },
      {
        id: "buildings-fill",
        type: "fill",
        source: "buildings",
        filter: ["!=", ["get", "area"], "ground"],
        paint: {
          "fill-color": "#FFFFFF",
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.9, 16, 1],
        },
      },
      {
        id: "buildings-outline",
        type: "line",
        source: "buildings",
        paint: {
          "line-color": "#1A1A1A",
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.3, 16, 0.55],
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 17, 1.4],
        },
      },
      {
        id: "buildings-label",
        type: "symbol",
        source: "buildings",
        minzoom: 14,
        layout: {
          "text-field": ["coalesce", ["get", "name"], ""],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10, 18, 14],
          "text-max-width": 8,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#1A1A1A",
          "text-halo-color": "#FFFFFF",
          "text-halo-width": 1.6,
          "text-opacity": 0.85,
        },
      },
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
        paint: {
          // 骑行可走的路：实线
          "line-color": "#1A1A1A",
          "line-width": ["interpolate", ["linear"], ["zoom"], 14, 1.4, 17, 2.6, 19, 4.5],
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0.4, 17, 0.62],
        },
      },
      {
        id: "ways-foot",
        type: "line",
        source: "ways",
        filter: ["==", ["get", "ride"], false],
        paint: {
          // 只能步行的：虚线。一眼能看出哪里骑车过不去
          "line-color": "#1A1A1A",
          "line-width": ["interpolate", ["linear"], ["zoom"], 14, 1.4, 17, 2.6, 19, 4.5],
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0.5, 17, 0.72],
          "line-dasharray": [2, 2],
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
    paint: { "line-color": "#FFFFFF", "line-width": 9, "line-opacity": 0.9 },
  },
  {
    id: "route-line",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#2F6FED", "line-width": 5 },
  },
];

export function allLayers(): LayerSpec[] {
  return CAMPUS_LAYERS;
}
