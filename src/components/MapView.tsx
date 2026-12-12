"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { gcj02ToWgs84, pointInPolygon } from "@/map/locate/geo";
import {
  allLayers,
  ROUTE_LAYERS,
  CATEGORY_COLORS,
  CATEGORY_LINES,
  CATEGORY_LABELS,
  POI_COLORS,
  POI_LABELS,
} from "@/map/layers/registry";
import {
  CAMPUS_OUTLINE_ID,
  withUnnamedOnly,
  buildingFillFilter,
  buildingLabelFilter,
  buildingOutlineFilter,
  groundFilter,
} from "@/map/layers/filters";
import { CATEGORIES, POI_CATEGORIES, type Category, type PoiCategory } from "@/map/category";
import { colors } from "@/styles/tokens";
import { MapExploreEntry } from "@/components/map-art/MapExploreEntry";
import { ExplorerShell } from "@/components/map-explore/ExplorerShell";
import { buildExplorePlaces, resolveExplorePlace } from "@/map/explore/places";
import type { ExplorePlace } from "@/map/explore/model";
import { PoiArtFilters } from "@/components/map-art/PoiArtFilters";
import "@/components/map-art/map-game.css";
import { type ArtPoiCategory } from "@/map/art/asset-registry";
import { installLandmarkLayer, LANDMARK_INTERACTIVE_LAYER_IDS } from "@/map/art/landmark-layer";
import { installPixelTextures, syncPixelTextures } from "@/map/art/pixel-textures";
import { createArtLayerManager } from "@/map/art/art-layer-manager";
import { applyPixelPalette } from "@/map/art/palette";
import { createPoiIconLayer, registerPoiImages, syncPoiArtFilter, POI_ART_INTERACTIVE_LAYER_IDS } from "@/map/art/poi-icons";
import { DEFAULT_CATEGORIES, type Annotation } from "@/map/annotate/schema";
import { cutRegion, type LngLat } from "@/map/dev/cut";
import { LABEL_MIN_ZOOM, LABEL_STEPS, tierIndexForZoom, type LabelTier } from "@/map/labels";
import { eventStatus, formatEventTime, statusRank, TIME_KIND_LABEL } from "@/map/events/status";
import type { EventItem } from "@/map/events/types";
import type { Note, PlaceHeat } from "@/map/notes/aggregate";
import {
  loadMyCar,
  saveMyCar,
  clearMyCar,
  matchesMyCar,
  MY_CAR_NAME,
  type MyCar,
} from "@/map/personal/mycar";

type EvFilter = "all" | "placed" | "live" | "soon" | "later" | "done" | "none";
type Place = { id: number; name: string; kind: string; lng: number; lat: number; meters?: number };
type Pt = { lng: number; lat: number; label: string };
type Route = {
  coords: [number, number][];
  meters: number;
  minutes: number;
  snapFrom: number;
  snapTo: number;
  mode: "walk" | "ride";
  walkOnlyMeters: number;
};
type Boundary = {
  bbox: [number, number, number, number];
  view: [number, number, number, number];
  margin: number;
  ring: [number, number][];
};

const STYLE = "https://tiles.openfreemap.org/styles/positron";

function fmtWhen(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function signedArea(ring: [number, number][]): number {
  let s = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return s / 2;
}
const SNAP_WARN = 80;

/** 搜索结果里的距离，够近就说到米，远了说公里 */
function fmtMeters(m?: number): string | null {
  if (m === undefined) return null;
  return m < 1000 ? `距 ${m} 米` : `距 ${(m / 1000).toFixed(1)} 公里`;
}

/**
 * 浮动面板的高度约束：面板都贴在右侧工具栏上方（bottom 13rem），
 * 高度最多占到距顶部 1rem 为止，超出就在面板内部滚动。
 * 新加面板必须带上这两个类之一，否则内容一多就会被裁到屏幕外
 * （src/components/panels.test.ts 会检查）。
 */
const PANEL_SCROLL = "max-h-[calc(100dvh-10rem-var(--map-safe-bottom))] overflow-y-auto";
const CARD_SCROLL = "max-h-[calc(100dvh-16rem-var(--map-safe-bottom))] overflow-y-auto";

export default function MapView() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{ start?: maplibregl.Marker; end?: maplibregl.Marker }>({});
  /** 开发者模式里拖动的那个点 */
  const devMarker = useRef<maplibregl.Marker | null>(null);

  const [boundary, setBoundary] = useState<Boundary | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  // 地图图层全部就绪。深链预设的路线可能比地图加载先到，
  // 画路线/标记的 effect 要等这个标志，不然先到的路线画不出来。
  // A revision replays live source data and filters after every style installation.
  const [mapReady, setMapReady] = useState(0);
  const fittedRoute = useRef<Route | null>(null);
  const landmarkArt = useRef<ReturnType<typeof installLandmarkLayer> | null>(null);
  const loadedPoiArt = useRef<ReadonlySet<ArtPoiCategory>>(new Set());
  const [poiFilter, setPoiFilter] = useState<ArtPoiCategory | null>(null);
  const [explorerActive, setExplorerActive] = useState(true);
  const [explorePlaces, setExplorePlaces] = useState<ExplorePlace[]>([]);
  const exploreCatalogueReady = useRef(false);
  const [exploreLoadError, setExploreLoadError] = useState<string | null>(null);
  const [exploreSelection, setExploreSelection] = useState<{ placeId: string; nonce: number } | null>(null);

  const [start, setStart] = useState<Pt | null>(null);
  const [end, setEnd] = useState<Pt | null>(null);
  const [mode, setMode] = useState<"walk" | "ride">("walk");
  const [route, setRoute] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 起点终点各自有独立的搜索框
  const [panel, setPanel] = useState<"start" | "end" | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);

  const [locating, setLocating] = useState(false);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [visible, setVisible] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(allLayers().map((l) => [l.id, l.defaultVisible])),
  );
  const [showLayers, setShowLayers] = useState(false);
  const [annotating, setAnnotating] = useState(false);
  const [draft, setDraft] = useState<{ lng: number; lat: number } | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftCategory, setDraftCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [saving, setSaving] = useState(false);

  // 分类筛选：点图例里的某一类，只看这类建筑；再点取消
  const [catFilter, setCatFilter] = useState<Category | null>(null);
  // 点建筑弹出的信息卡
  const [cardTab, setCardTab] = useState<"events" | "notes" | null>(null);
  const [card, setCard] = useState<{
    id?: string | number;
    name: string; category: string; lng: number; lat: number;
    tags?: Record<string, string>; note?: string; source?: string;
  } | null>(null);
  // 标注列表面板
  const [showList, setShowList] = useState(false);
  /** 标注改名：点「改名」后出现输入框，回车或点保存提交 */
  const [annEdit, setAnnEdit] = useState<{ id: string; name: string } | null>(null);
  // 鼠标经纬度读数（标注时对照坐标用）
  const [cursor, setCursor] = useState<{ lng: number; lat: number } | null>(null);

  // 顶层四个模式：导航 / 查看 / 用户 / 开发者。每个模式自己占一块界面，
  // 不再把各种功能全塞进弹窗里互相打架。
  const [uiMode, setUiMode] = useState<"nav" | "view" | "user" | "dev">("view");
  // 三种出行方式对应三套路网：步行=全部，骑车=只留能骑的实线，校车=只留三条线路
  const [travel, setTravel] = useState<"walk" | "ride" | "bus">("walk");
  // 开发者模式：在地图上点两个点画一条线，把线以上、两点之间的区域从校园数据里裁掉
  const [devMode, setDevMode] = useState(false);
  // 我的车：只存在这台设备上，用于「我停哪了」
  const [myCar, setMyCar] = useState<MyCar | null>(null);
  const [showCar, setShowCar] = useState(false);
  const [carMsg, setCarMsg] = useState<string | null>(null);
  const [devPts, setDevPts] = useState<LngLat[]>([]);
  const [devBusy, setDevBusy] = useState(false);
  const [devMsg, setDevMsg] = useState<string | null>(null);
  /** 这个页面连的是哪个工作目录、已保存几条裁切线——避免在 3000/3100 之间搞混 */
  const [devWhere, setDevWhere] = useState<{ root: string; saved: number } | null>(null);
  /** 框选：在地方页拖一个矩形，把里面的点一次选出来（批量隐藏/删除） */
  const [devBoxOn, setDevBoxOn] = useState(false);
  // 框选的矩形用 HTML 画（像素坐标），跟 queryRenderedFeatures 用的像素包围盒
  // 是同一个东西——之前用地图图层按经纬度画，斜视/任意缩放时会出现「框和选中的
  // 区域不一样大」的错位。
  const [boxRect, setBoxRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [devMulti, setDevMulti] = useState<{ id: string; name: string }[]>([]);
  /** 待保存队列：改完先攒着，最后一次提交、只重建一次 */
  const [devQueue, setDevQueue] = useState<
    (
      | { kind: "edit"; key: string; label: string; entry: Record<string, unknown> }
      | { kind: "cut"; key: string; label: string; from: [number, number]; to: [number, number] }
      | { kind: "remove"; key: string; label: string; ts: string }
      | { kind: "label"; key: string; label: string; name: string; tier: number | null }
    )[]
  >([]);
  /** 开发者模式面板里当前在哪个页：裁剪 / 地点 / 建筑 / 显示 */
  const [devTab, setDevTab] = useState<"cut" | "place" | "building" | "label">("cut");
  /** 建筑页：框选多栋楼，把一片建筑统一成一个名字 */
  const [bldBoxOn, setBldBoxOn] = useState(false);
  const [bldMulti, setBldMulti] = useState<{ id: string; name: string }[]>([]);
  const [bldName, setBldName] = useState("");
  const [bldCat, setBldCat] = useState<Category | "">("");
  const [bldCollege, setBldCollege] = useState("");
  const [bldNote, setBldNote] = useState("");
  /** 地点页：点位的归类是 POI 那一套（充电桩/快递点…），和建筑的八类分开 */
  const [devPoiCat, setDevPoiCat] = useState<PoiCategory | "">("");
  /** 群组：一片建筑共用一个名字，选中一栋就能加进某个已有群组 */
  const [devGroupNames, setDevGroupNames] = useState<string[]>([]);
  const [devGroup, setDevGroup] = useState("");
  /** 表单模式：全屏，左边是全部楼的文字列表，右边改属性；不进地图、不弹第二层 */
  const [devForm, setDevForm] = useState(false);
  const [formRows, setFormRows] = useState<
    {
      id: string;
      name: string;
      category: Category;
      tier: number;
      group: string | null;
      college: string;
      note: string;
      priority: number;
    }[]
  >([]);
  /** 表单里的排序：按占位顺序（priority 小在前）还是按名字 */
  const [formSort, setFormSort] = useState<"priority" | "name">("priority");
  const [formQ, setFormQ] = useState("");
  const [formCat, setFormCat] = useState<Category | "">("");
  const [formTierFilter, setFormTierFilter] = useState<number | "">("");
  // 活动：数据由 scripts/events/sync.ts 生成，前端只读 /api/events
  const [events, setEvents] = useState<EventItem[]>([]);
  const [showEvents, setShowEvents] = useState(false);
  const [evSel, setEvSel] = useState<EventItem | null>(null);
  const [evFilter, setEvFilter] = useState<EvFilter>("all");
  // 地点留言的热度与正在编辑的那条
  const [heat, setHeat] = useState<PlaceHeat[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  // 人和层已有的身份：留言/标注都以这个身份发，不再让人手填名字
  const [identity, setIdentity] = useState<{ id: string; name: string } | null>(null);
  // 当前地点下的留言正文（不是只给个条数——卡片要把人家说的话列出来）
  const [placeNotes, setPlaceNotes] = useState<Note[]>([]);
  const [noteSel, setNoteSel] = useState<PlaceHeat | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteAuthor, setNoteAuthor] = useState("");
  const [noteMsg, setNoteMsg] = useState<string | null>(null);
  const [formSel, setFormSel] = useState<string | null>(null);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formUnnamed, setFormUnnamed] = useState(false);
  const [formCatE, setFormCatE] = useState<Category | "">("");
  const [formCollege, setFormCollege] = useState("");
  const [formNote, setFormNote] = useState("");
  /** 只显示没名字的楼：补名字时一趟趟扫，有名字的先藏起来 */
  const [devUnnamed, setDevUnnamed] = useState(false);
  /** 地点页里选中的点或楼，改名前先看它现在叫什么 */
  const [devSel, setDevSel] = useState<{
    type: "place" | "building"; id: string; name: string; category?: string; group?: string;
  } | null>(null);
  const [devName, setDevName] = useState("");
  /** 地点页里可改的楼栋属性：归类、所属、备注 */
  const [devCat, setDevCat] = useState<Category | "">("");
  const [devCollege, setDevCollege] = useState("");
  const [devNote, setDevNote] = useState("");
  /** 选中时记下原始值，保存时只提交改动过的那几项（清空也算改动） */
  const [devOrig, setDevOrig] = useState<{ college: string; note: string }>({ college: "", note: "" });
  /** 移动点位：点了「移动」之后，下一次点地图就是新位置 */
  const [devPos, setDevPos] = useState<{ from: [number, number] | null; to: [number, number] | null }>({
    from: null,
    to: null,
  });
  /** 新增地点：点了「新增一个点」之后，下一次点地图就是它的位置 */
  const [devAdd, setDevAdd] = useState<{ on: boolean; at: [number, number] | null; name: string; cat: string }>({
    on: false,
    at: null,
    name: "",
    cat: "parcel",
  });
  const [devEdits, setDevEdits] = useState<
    {
      action: string;
      target: { id?: string | number; name?: string };
      to?: string;
      category?: string;
      tags?: Record<string, string>;
      note?: string;
      move?: [number, number];
      ts?: string;
    }[]
  >([]);

  const currentArtState = useRef({ buildingVisible: true, buildingCategory: null as string | null, devUnnamed: false });
  currentArtState.current = { buildingVisible: visible.buildings !== false, buildingCategory: catFilter, devUnnamed };

  // ---- 地图初始化 ----
  useEffect(() => {
    setMyCar(loadMyCar(window.localStorage));
  }, []);

  useEffect(() => {
    if (!container.current || map.current) return;
    let cancelled = false;
    let instance: maplibregl.Map | null = null;
    let artManager: ReturnType<typeof createArtLayerManager> | undefined;

    (async () => {
      let bd: Boundary;
      try {
        bd = await fetch("/api/boundary").then((r) => r.json());
      } catch {
        if (!cancelled) setMapError("校园边界数据加载失败");
        return;
      }
      if (cancelled || !container.current) return;
      setBoundary(bd);

      const [w, s, e, n] = bd.bbox;
      let m: maplibregl.Map;
      try {
        // 支持 ?lng=&lat=&z= 直接定位，演示和核对数据时省得手动拖
        const params = new URLSearchParams(window.location.search);
        const pLng = Number(params.get("lng"));
        const pLat = Number(params.get("lat"));
        const pZ = Number(params.get("z"));
        const hasCam =
          Number.isFinite(pLng) && Number.isFinite(pLat) && Number.isFinite(pZ) && pZ > 0;
        m = new maplibregl.Map({
          container: container.current,
          style: STYLE,
          center: hasCam
            ? [pLng, pLat]
            : [(bd.view[0] + bd.view[2]) / 2, (bd.view[1] + bd.view[3]) / 2],
          zoom: hasCam ? pZ : 15.4,
          // 镜头边界比校园大一圈，边缘的建筑要能拖到屏幕中央才看得清。
          // 校外内容靠遮罩盖住，不靠镜头出界。
          maxBounds: [w - bd.margin, s - bd.margin, e + bd.margin, n + bd.margin],
          attributionControl: false,
        });
      } catch {
        if (!cancelled) {
          setMapError("这个浏览器开不了 WebGL，地图画不出来。换用 Safari 或 Chrome 试试。");
        }
        return;
      }
      instance = m;
      if (process.env.NODE_ENV === "development") {
        (window as unknown as { __map?: maplibregl.Map }).__map = m;
      }

      artManager = createArtLayerManager(m, {
        install: async ({ signal, isCurrent }) => {
          const sourceData: Record<string, unknown> = {};
          const addSource = (id: string, source: maplibregl.SourceSpecification) => {
            if (isCurrent() && !m.getSource(id)) m.addSource(id, source);
          };
          const addLayer = (layer: maplibregl.LayerSpecification) => {
            if (isCurrent() && !m.getLayer(layer.id)) m.addLayer(layer);
          };
          for (const l of m.getStyle().layers) {
            if (l.type === "fill" && l.id.includes("building")) {
              m.setLayoutProperty(l.id, "visibility", "none");
            }
          }

          await Promise.all(
            allLayers().map(async (spec) => {
              try {
                const data = await fetch(spec.dataUrl, { signal }).then((r) => {
                  if (!r.ok) throw new Error(`${spec.id}: HTTP ${r.status}`);
                  return r.json();
                });
                if (!isCurrent()) return;
                sourceData[spec.id] = data;
                addSource(spec.id, { type: "geojson", data });
                for (const layer of spec.layers) {
                  addLayer({
                    ...layer,
                    layout: {
                      ...layer.layout,
                      visibility: visible[spec.id] === false ? "none" : "visible",
                    },
                  });
                }
              } catch (err) {
                if (isCurrent()) console.warn(`图层 ${spec.id} 加载失败`, err);
              }
            }),
          );

          if (!isCurrent()) return;

          // 地点留言的热度：人多的地方才有光圈，热门一个地点只有一圈
          addSource("notes", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          addLayer({
            id: "notes-heat",
            type: "circle",
            source: "notes",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["get", "voices"], 1, 14, 6, 34],
              // 中性色：留言有就用一圈淡底提示，不靠颜色抢注意力
              "circle-color": colors.primary,
              "circle-opacity": 0.12,
              "circle-blur": 0.6,
            },
          });

          addSource("annotations", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          addLayer({
            id: "annotations-circle",
            type: "circle",
            source: "annotations",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 4, 17, 7, 19, 10],
              "circle-color": colors.danger,
              "circle-stroke-color": colors.primary_fg,
              "circle-stroke-width": 2,
            },
          });
          addLayer({
            id: "annotations-label",
            type: "symbol",
            source: "annotations",
            minzoom: 15,
            layout: {
              "text-field": ["get", "name"],
              "text-font": ["Noto Sans Regular"],
              "text-size": 12,
              "text-offset": [0, 1.4],
              "text-anchor": "top",
              "text-allow-overlap": false,
            },
            paint: {
              "text-color": colors.danger,
              "text-halo-color": colors.primary_fg,
              "text-halo-width": 1.8,
            },
          });

          // 校外遮罩：整个世界减去校园，填成底色。
          // 洞的环绕方向必须和外环相反，否则 MapLibre 会把洞当独立多边形。
          const world: [number, number][] = [
            [-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85],
          ];
          const hole = signedArea(world) > 0 === signedArea(bd.ring) > 0
            ? [...bd.ring].reverse()
            : bd.ring;
          addSource("mask", {
            type: "geojson",
            data: {
              type: "Feature",
              properties: {},
              geometry: { type: "Polygon", coordinates: [world, hole] },
            },
          });
          addLayer({
            id: "mask-fill",
            type: "fill",
            source: "mask",
            paint: { "fill-color": colors.surface, "fill-opacity": 1 },
          });
          // 校内图层必须盖在遮罩之上。
          for (const id of ["buildings-ground", "buildings-fill", "buildings-outline",
                            "buildings-label", "buildings-label-1", "buildings-label-2", "buildings-label-3",
                            "ways-ride", "ways-foot",
                            "bus-line", "bus-stop", "bus-stop-label",
                            "pois-circle", "pois-label", "groups-label",
                            "events-halo", "events-circle", "events-label",
                            "notes-heat",
                            "annotations-circle", "annotations-label"]) {
            if (m.getLayer(id)) m.moveLayer(id);
          }

          // 开发者模式的裁切线预览：红线 + 半透明区域
          addSource("dev-line", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          addSource("dev-region", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          // 框选用的矩形
          addSource("dev-box", {
            type: "geojson",
            data: { type: "FeatureCollection", features: [] },
          });
          addLayer({
            id: "dev-box-fill",
            type: "fill",
            source: "dev-box",
            paint: { "fill-color": colors.primary, "fill-opacity": 0.12 },
          });
          addLayer({
            id: "dev-box-line",
            type: "line",
            source: "dev-box",
            paint: { "line-color": colors.primary, "line-width": 1, "line-dasharray": [4, 3] },
          });
          addLayer({
            id: "dev-region-fill",
            type: "fill",
            source: "dev-region",
            paint: { "fill-color": colors.danger, "fill-opacity": 0.15 },
          });
          addLayer({
            id: "dev-region-outline",
            type: "line",
            source: "dev-region",
            paint: { "line-color": colors.danger, "line-width": 1, "line-dasharray": [3, 3] },
          });
          addLayer({
            id: "dev-cutline",
            type: "line",
            source: "dev-line",
            filter: ["==", ["geometry-type"], "LineString"],
            paint: { "line-color": colors.danger, "line-width": 2, "line-dasharray": [6, 4] },
          });
          addLayer({
            id: "dev-points",
            type: "circle",
            source: "dev-line",
            filter: ["==", ["geometry-type"], "Point"],
            paint: {
              "circle-radius": 5,
              "circle-color": colors.danger,
              "circle-stroke-width": 2,
              "circle-stroke-color": colors.primary_fg,
            },
          });

          addSource("route", {
            type: "geojson",
            data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } },
          });
          for (const layer of ROUTE_LAYERS) addLayer(layer);
          applyPixelPalette(m);
          installPixelTextures(m);
          const loadedIcons = await registerPoiImages(m, { isCurrent });
          if (!isCurrent()) return;
          loadedPoiArt.current = loadedIcons;
          const poiIcons = createPoiIconLayer(loadedIcons);
          if (poiIcons && m.getSource("pois")) {
            addLayer(poiIcons);
            // Artwork never covers the navigation route or its casing.
            m.moveLayer(poiIcons.id, "route-casing");
          }
          const destinations = buildExplorePlaces(sourceData.pois);
          if (destinations.length) {
            // Exploration shares existing destinations, not the reference prototype's image coordinates.
            exploreCatalogueReady.current = true;
            setExplorePlaces((current) => current.length ? current : destinations);
            setExploreLoadError(null);
          } else if (!exploreCatalogueReady.current) {
            setExplorerActive(false);
            setUiMode("view");
            setExploreLoadError("探索地点暂时未能加载，已保留原地图工具。请重新加载后再试。");
          }
          if (sourceData.buildings && sourceData.pois) {
            landmarkArt.current = installLandmarkLayer(m, {
              buildings: sourceData.buildings as Parameters<typeof installLandmarkLayer>[1]["buildings"],
              places: sourceData.pois as Parameters<typeof installLandmarkLayer>[1]["places"],
              isCurrent, signal, initialState: currentArtState.current,
            });
          }
        },
        onReady: () => { if (!cancelled) setMapReady((revision) => revision + 1); },
        onError: (err) => console.warn("地图样式恢复失败", err),
      });

      map.current = m;
    })();

    return () => {
      cancelled = true;
      artManager?.dispose();
      landmarkArt.current?.dispose();
      landmarkArt.current = null;
      instance?.remove();
      map.current = null;
    };
  }, []);

  // ---- 算路 ----
  useEffect(() => {
    if (!start || !end) {
      setRoute(null);
      setError(null);
      setRouting(false);
      return;
    }
    let cancelled = false;
    setRouting(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/route?from=${start.lng},${start.lat}&to=${end.lng},${end.lat}&mode=${mode}`,
        );
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setRoute(null);
          setError(data.error ?? "算不出路线");
        } else {
          setError(null);
          setRoute(data);
        }
      } catch {
        if (!cancelled) setError("请求失败");
      } finally {
        if (!cancelled) setRouting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [start, end, mode]);

  // ---- 点地图：标注模式打点；点建筑弹信息卡；点空地设终点 ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const onClick = (ev: maplibregl.MapMouseEvent) => {
      const { lng, lat } = ev.lngLat;
      const hitsIn = (ids: readonly string[]) => {
        const layers = ids.filter((id) => m.getLayer(id));
        return layers.length ? m.queryRenderedFeatures(ev.point, { layers }) : [];
      };
      if (devMode && devTab === "cut") {
        // 第三个点开始重新起一条线
        setDevPts((prev) => (prev.length >= 2 ? [[lng, lat]] : [...prev, [lng, lat]]));
        setDevMsg(null);
        return;
      }
      if (devMode && devTab === "place" && devBoxOn) return;
      if (devMode && devTab === "building" && bldBoxOn) return;
      if (devMode && devTab === "place" && devAdd.on) {
        // 新增地点：点哪就是哪，位置进了面板再填名字和归类
        setDevAdd((a) => ({ ...a, at: [lng, lat] }));
        setDevMsg(null);
        return;
      }
      if (devMode && devTab === "place") {
        // 地点页只管「点」：充电桩、快递点、校车站…楼在建筑页，两边不混在一起
        const poi = hitsIn([...POI_ART_INTERACTIVE_LAYER_IDS, "pois-circle"]);
        if (!poi.length) {
          setDevSel(null);
          return;
        }
        const p = poi[0].properties as Record<string, unknown>;
        const cat = p.category ? String(p.category) : undefined;
        setDevSel({
          type: "place",
          id: String(p.id ?? ""),
          name: String(p.name ?? ""),
          category: cat,
        });
        setDevName(String(p.name ?? ""));
        setDevCat("");
        setDevPoiCat(
          cat && (POI_CATEGORIES as readonly string[]).includes(cat) ? (cat as PoiCategory) : "",
        );
        setDevCollege("");
        setDevNote((p.note as string) ?? "");
        setDevOrig({ college: "", note: (p.note as string) ?? "" });
        const g = poi[0].geometry;
        setDevPos({
          from: g.type === "Point" ? [g.coordinates[0], g.coordinates[1]] : null,
          to: null,
        });
        return;
      }
      if (devMode && devTab === "building") {
        // 建筑页只管「楼」：点轮廓选中，改名/归类/所属/备注、隐藏删除、调楼名层级
        const b = hitsIn(["buildings-fill"]);
        const hit = b.find((f) => String((f.properties as Record<string, unknown>).id) !== CAMPUS_OUTLINE_ID);
        if (!hit) {
          setDevSel(null);
          return;
        }
        const p = hit.properties as Record<string, unknown>;
        const tags = p.tags as Record<string, string> | undefined;
        setDevSel({
          type: "building",
          id: String(p.id ?? ""),
          name: String(p.name ?? ""),
          category: p.category ? String(p.category) : undefined,
          group: (p.groupName as string) ?? undefined,
        });
        setDevName(String(p.name ?? ""));
        setDevCat(
          p.category && (CATEGORIES as readonly string[]).includes(String(p.category))
            ? (String(p.category) as Category)
            : "",
        );
        setDevCollege(tags?.college ?? "");
        setDevNote((p.note as string) ?? "");
        setDevOrig({ college: tags?.college ?? "", note: (p.note as string) ?? "" });
        setDevGroup((p.groupName as string) ?? "");
        setDevPos({ from: null, to: null });
        return;
      }
      if (!boundary || !pointInPolygon([lng, lat], boundary.ring)) return;
      // 命中活动点 → 活动卡（比楼与生活点优先：活动是「现在有事」）
      const evHits = hitsIn(["events-circle"]);
      if (evHits.length) {
        const raw = evHits[0].properties as Record<string, unknown>;
        const found = events.find((e) => e.id === raw.id) ?? (raw as unknown as EventItem);
        setEvSel(found);
        setCard(null);
        return;
      }
      // 留言热度圈（那团淡雾）只是「这里有人讨论」的提示，本身不可点：
      // 点它就等于点下面的楼/点，走同一条卡片路径，避免两个入口重复。
      if (annotating) {
        setDraft({ lng, lat });
        return;
      }
      // 命中生活点 → 信息卡（带来源与可信度说明）
      const poiHits = hitsIn([...POI_ART_INTERACTIVE_LAYER_IDS, "pois-circle"]);
      if (poiHits.length) {
        const p = poiHits[0].properties as Record<string, unknown>;
        const [plng, plat] = (poiHits[0].geometry as { coordinates: [number, number] }).coordinates;
        setCardTab(null);
        setCard({
          id: p.id as string | number | undefined,
          name: (p.name as string) || "未命名地点",
          category: (p.category as string) || "other",
          lng: plng, lat: plat,
          note: (p.note as string) || undefined,
          source: (p.source as string) || undefined,
        });
        return;
      }
      // Illustration position is decorative; navigation continues to use the original destination.
      const landmarkHits = hitsIn(LANDMARK_INTERACTIVE_LAYER_IDS);
      if (landmarkHits.length) {
        const p = landmarkHits[0].properties;
        setCardTab(null);
        setCard({ id: p.id, name: p.name, category: p.category || "public",
          lng: Number(p.navLng), lat: Number(p.navLat), note: p.note, source: p.source });
        return;
      }
      // 命中建筑 → 信息卡（不直接设终点，卡上有「到这里」）
      const hits = hitsIn(["buildings-fill"]);
      if (hits.length) {
        const p = hits[0].properties as Record<string, unknown>;
        setCardTab(null);
        setCard({
          id: p.id as string | number | undefined,
          name: (p.name as string) || "未命名建筑",
          category: (p.category as string) || "other",
          lng, lat,
          tags: p.tags as Record<string, string> | undefined,
          note: p.note as string | undefined,
          source: p.source as string | undefined,
        });
        return;
      }
      // 点到空白处：不管在哪个模式，先把弹出的东西收掉（点外面＝退出）
      setCard(null);
      setEvSel(null);
      setNoteSel(null);
      setDraft(null);
      // 只有导航模式才把空白点当终点；查看/用户/开发者模式不许在地图上落红点
      if (uiMode !== "nav") return;
      const pt: Pt = { lng, lat, label: "地图上选的点" };
      setEnd(pt);
    };
    const onMove = (ev: maplibregl.MapMouseEvent) => {
      setCursor({ lng: ev.lngLat.lng, lat: ev.lngLat.lat });
    };
    m.on("click", onClick);
    m.on("mousemove", onMove);
    return () => {
      m.off("click", onClick);
      m.off("mousemove", onMove);
    };
  }, [boundary, annotating, devMode, devTab, uiMode, events, heat]);

  // ---- 开发者模式：更新裁切线预览 ----
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady) return;
    const line = m.getSource("dev-line") as maplibregl.GeoJSONSource | undefined;
    const region = m.getSource("dev-region") as maplibregl.GeoJSONSource | undefined;
    if (!line || !region) return;
    const features: unknown[] = devPts.map((p) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "Point", coordinates: p },
    }));
    if (devPts.length === 2) {
      features.push({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: devPts },
      });
    }
    line.setData({ type: "FeatureCollection", features } as never);

    let cut: unknown[] = [];
    if (devPts.length === 2) {
      try {
        cut = [
          {
            type: "Feature",
            properties: {},
            geometry: { type: "Polygon", coordinates: [cutRegion(devPts[0], devPts[1])] },
          },
        ];
      } catch (err) {
        setDevMsg((err as Error).message);
      }
    }
    region.setData({ type: "FeatureCollection", features: cut } as never);
  }, [devPts, mapReady]);

  // 进开发者模式时把已有的群组名拉一遍：选中一栋楼后可以直接从下拉里挑群组
  useEffect(() => {
    if (!devMode) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/buildings");
        const geo = (await res.json()) as {
          features?: { properties?: Record<string, unknown> }[];
        };
        const count = new Map<string, number>();
        for (const f of geo.features ?? []) {
          const p = f.properties ?? {};
          const n = (((p.groupName as string) || (p.name as string) || "") as string).trim();
          if (!n) continue;
          count.set(n, (count.get(n) ?? 0) + 1);
        }
        if (!alive) return;
        setDevGroupNames(
          [...count.entries()]
            .filter(([, n]) => n > 1)
            .map(([n]) => n)
            .sort((a, b) => a.localeCompare(b, "zh")),
        );
      } catch {
        // 拉不到就手打群组名，别的照常
      }
    })();
    return () => {
      alive = false;
    };
  }, [devMode]);

  // 进开发者模式时问一下：服务是哪个目录起的、已经存了几条线。
  // 两个工作区各起一个服务时，点下去的改动只会落在它自己那个目录里。
  useEffect(() => {
    if (!devMode) return;
    (async () => {
      try {
        const [h, c, e] = await Promise.all([
          fetch("/api/health").then((r) => r.json()),
          fetch("/api/dev/cut").then((r) => r.json()),
          fetch("/api/dev/edit").then((r) => r.json()),
        ]);
        setDevWhere({
          root: (h as { root?: string }).root ?? "未知目录",
          saved: ((c as { segments?: unknown[] }).segments ?? []).length,
        });
        setDevEdits(
          ((e as { edits?: { action: string; target: { id?: string | number; name?: string }; to?: string }[] }).edits ?? []),
        );
      } catch {
        setDevWhere(null);
      }
    })();
  }, [devMode]);

  const applyDevCut = () => {
    if (devPts.length !== 2) return;
    const from = devPts[0];
    const to = devPts[1];
    if (Math.abs(from[0] - to[0]) < 1e-6) {
      setDevMsg("两个点要在东西方向分开，不能竖着点");
      return;
    }
    setDevQueue((q) => [
      ...q,
      {
        kind: "cut",
        key: `cut-${Date.now()}-${q.length}`,
        label: `裁掉 ${from[0].toFixed(5)},${from[1].toFixed(5)} 上方`,
        from,
        to,
      },
    ]);
    setDevPts([]);
    setDevMsg("已加入待保存，继续改；全部改完点「保存并刷新」");
  };

  /** 隐藏 / 删除：先入队，等「保存并刷新」一起提交 */
  const submitEdit = (action: "hide" | "delete") => {
    if (!devSel) return;
    // kind 很关键：只删点时不能让构建器顺着名字把同名的楼一起删掉
    const entry: Record<string, unknown> = {
      action,
      kind: devSel.type === "place" ? "point" : "building",
    };
    if (devSel.id) entry.id = devSel.id;
    else entry.name = devSel.name;
    setDevQueue((q) => [
      ...q,
      {
        kind: "edit",
        key: `${action}-${Date.now()}-${q.length}`,
        label: `${action === "hide" ? "隐藏" : "删除"}「${devSel.name || devSel.id}」`,
        entry,
      },
    ]);
    setDevMsg("已加入待保存，继续改；全部改完点「保存并刷新」");
  };

  /** 保存：名字、归类、所属、备注一次提交，落到同一条 edits.yaml */
  const submitSave = async () => {
    if (!devSel) return;
    setDevMsg(null);
    try {
      const body: Record<string, unknown> = {
        action: "set",
        id: devSel.id || undefined,
        name: devSel.name,
      };
      const to = devName.trim();
      if (to && to !== devSel.name) body.to = to;
      if (devSel.type === "place") {
        // 点位的归类是充电桩 / 快递点 / 校车站这一套，和建筑的八类不是一回事
        if (devPoiCat && devPoiCat !== devSel.category) body.category = devPoiCat;
      } else if (devCat && devCat !== devSel.category) {
        body.category = devCat;
      }
      const college = devCollege.trim();
      if (college !== devOrig.college) body.tags = { college };
      if (devNote.trim() !== devOrig.note) body.note = devNote.trim();
      const moved = devPos.to && (!devPos.from || devPos.to[0] !== devPos.from[0] || devPos.to[1] !== devPos.from[1]);
      if (moved && devPos.to) body.move = devPos.to;
      if (!body.to && !body.category && !body.tags && !body.note && !body.move) {
        setDevMsg("没有改动");
        return;
      }
      const what = [
        body.to ? `改名为「${devName.trim()}」` : "",
        body.category
          ? `归类 ${
              devSel.type === "place"
                ? POI_LABELS[devPoiCat as PoiCategory] ?? String(body.category)
                : CATEGORY_LABELS[devCat as Category]
            }`
          : "",
        body.move ? "挪了位置" : "",
        body.tags || body.note !== undefined ? "改属性" : "",
      ]
        .filter(Boolean)
        .join("、");
      setDevQueue((q) => [
        ...q,
        {
          kind: "edit",
          key: `set-${Date.now()}-${q.length}`,
          label: `${devSel.name || devSel.id}：${what}`,
          entry: body,
        },
      ]);
      setDevMsg("已加入待保存，继续改；全部改完点「保存并刷新」");
    } catch (err) {
      setDevMsg((err as Error).message);
    }
  };

  /** 批量隐藏 / 删除框选出来的点 */
  const submitMulti = (action: "hide" | "delete") => {
    if (!devMulti.length) return;
    const items = devMulti.map((p, i) => ({
      kind: "edit" as const,
      key: `${action}-multi-${Date.now()}-${i}`,
      label: `${action === "hide" ? "隐藏" : "删除"}「${p.name || p.id}」`,
      entry: { action, id: p.id, kind: "point" },
    }));
    setDevQueue((q) => [...q, ...items]);
    setDevMsg(`${items.length} 个已加入待保存`);
    setDevMulti([]);
    setDevBoxOn(false);
  };

  /** 建筑页：把选中的一栋楼加进已有群组（或退出群组） */
  const submitGroup = (clear: boolean) => {
    if (!devSel || devSel.type !== "building") return;
    const g = devGroup.trim();
    if (!clear && !g) {
      setDevMsg("先选一个群组，或者输一个群组名");
      return;
    }
    setDevQueue((q) => [
      ...q,
      {
        kind: "edit",
        key: `group-${Date.now()}-${q.length}`,
        label: clear ? `${devSel.name || devSel.id}：退出群组` : `${devSel.name || devSel.id} → 群组「${g}」`,
        entry: clear
          ? { action: "group", id: devSel.id, clear: true }
          : { action: "group", id: devSel.id, group: g },
      },
    ]);
    setDevMsg(clear ? "已加入待保存：退出群组" : `已加入待保存：进群组「${g}」`);
  };

  /** 建筑页：把框选的一片建筑统一成一个名字（大片公用一个名字） */
  const submitBuildingBatch = () => {
    if (!bldMulti.length) return;
    const to = bldName.trim();
    const college = bldCollege.trim();
    const note = bldNote.trim();
    if (!to && !bldCat && !college && !note) {
      setDevMsg("先填一个名字，或选一个归类，至少改一样");
      return;
    }
    const entries = bldMulti.map((b, i) => ({
      kind: "edit" as const,
      key: `bld-batch-${Date.now()}-${i}`,
      label: `${b.name || b.id}${to ? ` → ${to}` : ""}`,
      entry: {
        action: "set",
        id: b.id,
        ...(to ? { to } : {}),
        ...(bldCat ? { category: bldCat } : {}),
        ...(college ? { tags: { college } } : {}),
        ...(note ? { note } : {}),
      },
    }));
    setDevQueue((q) => [...q, ...entries]);
    setDevMsg(`${entries.length} 栋已加入待保存，点「保存并刷新」一起生效`);
    setBldMulti([]);
    setBldBoxOn(false);
    setBldName("");
    setBldCollege("");
    setBldNote("");
  };

  /** 撤销上一步：队列里有就先撤队列，没有就撤最近一条已保存的修订 */
  const undoLast = () => {
    if (devQueue.length) {
      const last = devQueue[devQueue.length - 1];
      setDevQueue((q) => q.slice(0, -1));
      setDevMsg(`已撤掉待保存的「${last.label}」`);
      return;
    }
    const idx = devEdits.map((e) => Boolean(e.ts)).lastIndexOf(true);
    if (idx < 0) {
      setDevMsg("没有可撤销的操作");
      return;
    }
    undoEdit(idx, devEdits[idx].ts);
  };

  /** 一次性提交：所有待保存的修订 + 裁切线，重建一次，然后刷新 */
  const saveAll = async () => {
    if (!devQueue.length) {
      setDevMsg("还没有要保存的改动");
      return;
    }
    setDevBusy(true);
    setDevMsg(null);
    try {
      const res = await fetch("/api/dev/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: devQueue.filter((i) => i.kind === "edit").map((i) => i.entry),
          remove: devQueue.filter((i) => i.kind === "remove").map((i) => i.ts),
          cuts: devQueue
            .filter((i) => i.kind === "cut")
            .map((i) => ({ from: i.from, to: i.to })),
          labels: devQueue
            .filter((i) => i.kind === "label")
            .map((i) => ({ name: i.name, tier: i.tier })),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "保存失败");
      setDevMsg("已保存并重建，刷新中…");
      setTimeout(() => window.location.reload(), 700);
    } catch (err) {
      setDevMsg((err as Error).message);
      setDevBusy(false);
    }
  };

  // ---- 表单模式：读全部楼、改层级与属性 ----
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = (await fetch("/api/events").then((r) => r.json())) as { events?: EventItem[] };
        if (alive) setEvents(data.events ?? []);
        const n = (await fetch("/api/notes").then((r) => r.json())) as {
          heat?: PlaceHeat[];
          notes?: Note[];
        };
        if (alive) {
          setHeat(n.heat ?? []);
          setAllNotes(n.notes ?? []);
        }
      } catch {
        if (alive) setEvents([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!mapReady) return;
    const src = map.current?.getSource("notes") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: heat.map((h) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [h.lng, h.lat] },
        properties: { placeId: h.placeId, voices: h.voices, count: h.count, hot: h.hot },
      })),
    });
  }, [heat, mapReady]);

  useEffect(() => {
    if (!devForm) return;
    let alive = true;
    void (async () => {
      try {
        const data = (await fetch("/api/buildings").then((r) => r.json())) as {
          features?: { properties: Record<string, unknown> }[];
        };
        const rows = (data.features ?? []).map((f) => {
          const p = (f.properties ?? {}) as Record<string, unknown>;
          const tags = (p.tags ?? {}) as Record<string, string>;
          return {
            id: String(p.id ?? ""),
            name: String(p.name ?? ""),
            category: ((p.category as Category) ?? "other") as Category,
            tier: Number(p.labelTier ?? 3),
            group: (p.groupName as string) ?? null,
            college: tags.college ?? "",
            note: (p.note as string) ?? "",
            priority: Number(p.priority ?? 9999),
          };
        });
        if (alive) setFormRows(rows);
      } catch {
        if (alive) setFormMsg("读建筑列表失败");
      }
    })();
    return () => {
      alive = false;
    };
  }, [devForm]);

  /** 同一栋楼只留一条待保存的层级改动，免得点了三次攒三条 */
  const queueLabel = (name: string, tier: number | null) => {
    if (!name.trim()) {
      setFormMsg("这栋楼还没有名字，先在右侧给它起个名字，再设它第几层出现");
      return;
    }
    setDevQueue((q) => {
      const rest = q.filter((i) => !(i.kind === "label" && i.name === name));
      return [
        ...rest,
        {
          kind: "label",
          key: `label:${name}`,
          label: `${name}：${tier === null ? "按类别" : `${LABEL_MIN_ZOOM[tier as LabelTier]} 级出现`}`,
          name,
          tier: tier === null ? null : LABEL_MIN_ZOOM[tier as LabelTier],
        },
      ];
    });
    setFormMsg(`${name} 已加入待保存`);
  };

  /** 右侧改归类/所属/备注，同样只入队，不立刻重建 */
  /** 手动把一栋楼的名字往前排/往后压：改它的 priority，数字越小越先摆 */
  const queuePriority = (row: { id: string; name: string; priority: number }, next: number) => {
    next = Math.round(next);
    setDevQueue((q) => [
      ...q.filter((i) => i.key !== `prio:${row.id}`),
      {
        kind: "edit",
        key: `prio:${row.id}`,
        label: `占位顺序 ${row.name || row.id} → ${next}`,
        entry: { action: "set", id: row.id, priority: next },
      },
    ]);
    setFormMsg(`${row.name || row.id} 的占位顺序改成 ${next}，保存后生效`);
  };

  /** 撤掉人工调的占位顺序，回到按类别与体量自动算的 */
  const queueClearPriority = (row: { id: string; name: string }) => {
    setDevQueue((q) => [
      ...q.filter((i) => i.key !== `prio:${row.id}`),
      {
        kind: "edit",
        key: `prio:${row.id}`,
        label: `占位顺序 ${row.name || row.id} 恢复自动`,
        entry: { action: "set", id: row.id, priority: null },
      },
    ]);
    setFormMsg(`${row.name || row.id} 的占位顺序保存后恢复自动`);
  };

  const queueAttrs = (
    row: { id: string; name: string; category: Category; college: string; note: string },
    category: Category | "",
    college: string,
    note: string,
  ) => {
    const entry: Record<string, unknown> = { action: "set", id: row.id };
    if (category && category !== row.category) entry.category = category;
    if (college !== row.college) entry.tags = { college };
    if (note !== row.note) entry.note = note;
    if (Object.keys(entry).length <= 2) {
      setFormMsg("属性没有改动");
      return;
    }
    setDevQueue((q) => [
      ...q,
      {
        kind: "edit",
        key: `edit:${row.id}:${q.length}`,
        label: `改属性 ${row.name || row.id}`,
        entry,
      },
    ]);
    setFormMsg(`${row.name || row.id} 的属性已加入待保存`);
  };

  /** 待保存里的层级改动，覆盖列表上显示的层级 */
  const pendingLabelTier = new Map<string, number | null>();
  for (const q of devQueue)
    if (q.kind === "label")
      pendingLabelTier.set(q.name, q.tier === null ? null : tierIndexForZoom(q.tier));

  const formVisible = formRows
    .filter((r) => {
      if (formCat && r.category !== formCat) return false;
      if (formTierFilter !== "") {
        const t = pendingLabelTier.has(r.name) ? pendingLabelTier.get(r.name) : r.tier;
        if (t !== formTierFilter) return false;
      }
      if (formUnnamed && r.name) return false;
      if (formQ.trim()) {
        const q = formQ.trim().toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !r.id.toLowerCase().includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) =>
      formSort === "priority"
        ? (a.name ? 0 : 1) - (b.name ? 0 : 1) ||
          a.priority - b.priority ||
          a.name.localeCompare(b.name, "zh")
        : a.name.localeCompare(b.name, "zh") || a.priority - b.priority,
    );

  const formSelected = formRows.find((r) => r.id === formSel) ?? null;

  // ---- 开发者模式：框选一批点 / 一批楼 ----
  useEffect(() => {
    const m = map.current;
    const boxing = devTab === "place" ? devBoxOn : devTab === "building" ? bldBoxOn : false;
    if (!m || !mapReady || !devMode || !boxing) return;
    const onlyBuilding = devTab === "building";
    const canvas = m.getCanvas();
    m.dragPan.disable();
    canvas.style.cursor = "crosshair";
    let start: maplibregl.Point | null = null;

    const draw = (a: maplibregl.Point, b: maplibregl.Point) => {
      const left = Math.min(a.x, b.x);
      const top = Math.min(a.y, b.y);
      setBoxRect({
        left,
        top,
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
      });
    };

    const onDown = (e: maplibregl.MapMouseEvent) => {
      start = e.point;
      draw(start, start);
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      if (start) draw(start, e.point);
    };
    const onUp = (e: maplibregl.MapMouseEvent) => {
      if (!start) return;
      const startPoint = start;
      const nw = m.unproject([Math.min(startPoint.x, e.point.x), Math.min(startPoint.y, e.point.y)]);
      const se = m.unproject([Math.max(startPoint.x, e.point.x), Math.max(startPoint.y, e.point.y)]);
      start = null;
      setBoxRect(null);
      // 注意：queryRenderedFeatures 的包围盒吃的是「屏幕像素」，给经纬度会当成像素，
      // 框就跑到地图左上角外面去，永远框不到东西（这里踩过）。
      // 四个方向各放宽 4 像素：点是小圆，贴着边缘画的框也该抓到它
      const PAD = 4;
      const box: [[number, number], [number, number]] = [
        [Math.min(startPoint.x, e.point.x) - PAD, Math.min(startPoint.y, e.point.y) - PAD],
        [Math.max(startPoint.x, e.point.x) + PAD, Math.max(startPoint.y, e.point.y) + PAD],
      ];
      // 地点页只框「点」；建筑页只框「楼」——两个页各管一类，免得误删。
      const hitLayers = (onlyBuilding ? ["buildings-fill"] : [...POI_ART_INTERACTIVE_LAYER_IDS, "pois-circle"]).filter((id) => m.getLayer(id));
      const hits = hitLayers.length ? m.queryRenderedFeatures(box, { layers: hitLayers }) : [];
      const picked = new Map<string, { id: string; name: string }>();
      for (const f of hits) {
        const props = f.properties as Record<string, unknown>;
        const id = String(props.id ?? "");
        if (!id || id === CAMPUS_OUTLINE_ID) continue;
        if (!onlyBuilding && props.dupOfBuilding) continue;
        picked.set(id, { id, name: String(props.name ?? "") });
      }
      if (onlyBuilding) {
        setBldMulti([...picked.values()]);
        setDevMsg(picked.size ? `框到 ${picked.size} 栋楼，可以统一起一个名字` : "框里没有楼");
      } else {
        setDevMulti([...picked.values()]);
        setDevMsg(picked.size ? `框到 ${picked.size} 个点，选隐藏或删除，会进待保存队列` : "框里没有点");
      }
    };

    m.on("mousedown", onDown);
    m.on("mousemove", onMove);
    m.on("mouseup", onUp);
    return () => {
      m.off("mousedown", onDown);
      m.off("mousemove", onMove);
      m.off("mouseup", onUp);
      m.dragPan.enable();
      canvas.style.cursor = "";
    };
  }, [devMode, devTab, devBoxOn, bldBoxOn, mapReady]);

  // ---- 开发者模式：选中的点可以直接在地图上拖 ----
  useEffect(() => {
    const m = map.current;
    if (devMarker.current) {
      devMarker.current.remove();
      devMarker.current = null;
    }
    if (!m || !devMode || devTab !== "place" || !devPos.from) return;
    const at = devPos.to ?? devPos.from;
    const el = document.createElement("div");
    el.style.cssText =
      "width:16px;height:16px;border-radius:9999px;background:" +
      colors.primary +
      ";box-shadow:0 0 0 3px rgba(255,255,255,.9),0 1px 4px rgba(0,0,0,.35);cursor:grab;";
    el.title = "拖动我改位置";
    const marker = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(at).addTo(m);
    marker.on("dragend", () => {
      const p = marker.getLngLat();
      setDevPos((prev) => ({ ...prev, to: [p.lng, p.lat] }));
      setDevMsg("位置已改，点「保存」生效");
    });
    devMarker.current = marker;
    return () => {
      marker.remove();
      devMarker.current = null;
    };
    // 只在选中对象/切页时重建；拖动过程中的坐标由 marker 自己维护
  }, [devMode, devTab, devPos.from]);

  /** 撤销一条已保存的修订：也先入队，随「保存并刷新」一起生效 */
  const undoEdit = (i: number, ts?: string) => {
    if (!ts) {
      setDevMsg("这条修订没有时间戳，暂时不能撤销（老的条目）");
      return;
    }
    const target = devEdits[i];
    setDevEdits((list) => list.filter((_, j) => j !== i));
    setDevQueue((q) => [
      ...q,
      {
        kind: "remove",
        key: `rm-${ts}`,
        label: `撤销 ${target?.to ? `改名「${target.to}」` : "一条修订"}`,
        ts,
      },
    ]);
    setDevMsg("已加入待保存，点「保存并刷新」生效");
  };

  // ---- 标记 ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const mk = (pt: Pt, color: string) => {
      const el = document.createElement("div");
      el.style.cssText =
        `width:18px;height:18px;border-radius:50%;background:${color};` +
        `border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)`;
      return new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([pt.lng, pt.lat])
        .addTo(m);
    };
    markers.current.start?.remove();
    markers.current.end?.remove();
    const nav = uiMode === "nav";
    markers.current.start = nav && start ? mk(start, colors.primary) : undefined;
    markers.current.end = nav && end ? mk(end, colors.danger) : undefined;
  }, [start, end, mapReady, uiMode]);

  // ---- 画路线 ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const src = m.getSource("route") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: route?.coords ?? [] },
    });
    if (!route) fittedRoute.current = null;
    if (route && route.coords.length > 1 && route !== fittedRoute.current) {
      fittedRoute.current = route;
      const b = new maplibregl.LngLatBounds(route.coords[0], route.coords[0]);
      for (const c of route.coords) b.extend(c);
      m.fitBounds(b, {
        padding: { top: 120, bottom: 236, left: 48, right: 48 },
        duration: 600,
      });
    }
  }, [route, mapReady]);

  // ---- 搜索 ----
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        // 带参照点：有起点用它，否则用屏幕中心，搜「充电桩」才能按远近排
        const ref =
          start ?? (map.current ? map.current.getCenter() : undefined);
        const pos = ref ? `&lng=${ref.lng}&lat=${ref.lat}` : "";
        const res = await fetch(`/api/places?q=${encodeURIComponent(q)}${pos}`);
        const data = await res.json();
        setResults(data.items ?? []);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query, start]);

  // ---- 图层可见性（合并出行方式：一套路网只亮它该亮的那几层）----
  // 步行=全部；骑车筛掉只能步行的虚线；校车只留三条线路，路网与点位全收。
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady) return;
    const bus = travel === "bus";
    const WAYS_FOOT = "ways-foot";
    const WAYS_RIDE = "ways-ride";
    const BUS_LAYERS = ["bus-line", "bus-stop", "bus-stop-label"];
    const BUS_HIDEOUT = ["pois-circle", "pois-label", "events-halo", "events-circle", "events-label", "notes-heat"];
    for (const spec of allLayers()) {
      for (const layer of spec.layers) {
        if (!m.getLayer(layer.id)) continue;
        let want = visible[spec.id] !== false;
        if (layer.id === WAYS_RIDE) want = visible.ways !== false && !bus;
        else if (layer.id === WAYS_FOOT) want = visible.ways !== false && !bus && travel === "walk";
        else if (BUS_LAYERS.includes(layer.id)) want = bus;
        if (bus && BUS_HIDEOUT.includes(layer.id)) want = false;
        m.setLayoutProperty(layer.id, "visibility", want ? "visible" : "none");
      }
    }
    for (const id of POI_ART_INTERACTIVE_LAYER_IDS) {
      if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", visible.pois !== false && !bus ? "visible" : "none");
    }
    syncPixelTextures(m, { buildingVisible: visible.buildings !== false, category: catFilter, devUnnamed, waysVisible: visible.ways !== false, travel });
    landmarkArt.current?.sync({ buildingVisible: visible.buildings !== false, buildingCategory: catFilter, devUnnamed });
  }, [visible, travel, catFilter, devUnnamed, mapReady]);

  // 人和层的身份：同一份 localStorage（readViewer 会顺手生成一个），
  // 再拿 /api/profiles 换出信息卡里的名字——地图这边不再另立一套身份。
  useEffect(() => {
    (async () => {
      try {
        const { readViewer, call } = await import("@/app/match/client");
        const viewer = readViewer();
        const data = await call<{ me: { id: string; name: string } | null }>("/api/profiles", viewer);
        if (data.me?.name) setIdentity({ id: data.me.id, name: data.me.name });
      } catch {
        setIdentity(null);
      }
    })();
  }, []);

  // 打开某个地点的留言面板时，把正文拉下来
  useEffect(() => {
    if (!noteSel) {
      setPlaceNotes([]);
      return;
    }
    let alive = true;
    fetch(`/api/notes?placeId=${noteSel.placeId}`)
      .then((r) => r.json())
      .then((data: { notes?: Note[] }) => {
        if (alive) setPlaceNotes(data.notes ?? []);
      })
      .catch(() => {
        if (alive) setPlaceNotes([]);
      });
    return () => {
      alive = false;
    };
  }, [noteSel]);
  // 支持 ?form=1 直接进建筑表单：他自己点来点去烦，发个链接就能开
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("form");
    if (raw === "1") {
      setExplorerActive(false);
      setUiMode("dev");
      setDevMode(true);
      setDevForm(true);
    }
  }, []);

  // 支持 ?events=1 直接展开活动面板：演示和核对时省一次点击
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("events") === "1") {
      setExplorerActive(false);
      setUiMode("view");
      setShowEvents(true);
    }
  }, []);

  // 支持 ?cat=college 直接带筛选打开：演示、核对颜色、给同事发链接都用得上
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("cat");
    if (raw && (CATEGORIES as readonly string[]).includes(raw)) {
      setCatFilter(raw as Category);
    }
  }, []);

  // ---- 搜索时把生活点的名字直接亮出来 ----
  // 平时生活点 16 级才显示名字，但用户刚搜完「充电桩」，结果就在屏幕上却看不见名字很怪。
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady || !m.getLayer("pois-label")) return;
    m.setLayerZoomRange("pois-label", results.length > 0 ? 0 : 16, 24);
  }, [results.length, mapReady]);

  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady) return;
    syncPoiArtFilter(m, loadedPoiArt.current, poiFilter);
  }, [poiFilter, mapReady]);

  // ---- 分类筛选 ----
  useEffect(() => {
    const m = map.current;
    if (!m || !mapReady) return;
    const byCat = catFilter ? ["==", ["get", "category"], catFilter] : null;
    const setF = (id: string, f: unknown) => {
      if (m.getLayer(id)) m.setFilter(id, f as maplibregl.FilterSpecification | undefined);
    };
    // 楼体与楼名按类过滤；所有分支都带着「排除校园轮廓」，见 layers/filters.ts
    setF("buildings-fill", withUnnamedOnly(buildingFillFilter(catFilter), devUnnamed));
    // 楼名分四层（13/15/17/19 级），过滤时要把层级条件一起带上，否则分类筛选会把层级冲掉
    LABEL_STEPS.forEach((_zoom, tier) => {
      const id = tier === 0 ? "buildings-label" : `buildings-label-${tier}`;
      setF(id, withUnnamedOnly(buildingLabelFilter(tier, catFilter), devUnnamed));
    });
    setF("buildings-outline", buildingOutlineFilter(catFilter));
    setF("buildings-ground", groundFilter(catFilter));
  }, [catFilter, devUnnamed, mapReady]);

  // ---- 标注 ----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const src = m.getSource("annotations") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: annotations
        .filter((a) => a.target.kind === "point")
        .map((a) => {
          const t = a.target as { lng: number; lat: number };
          return {
            type: "Feature" as const,
            properties: { id: a.id, name: a.name, category: a.category },
            geometry: { type: "Point" as const, coordinates: [t.lng, t.lat] },
          };
        }),
    });
  }, [annotations, mapReady]);

  useEffect(() => {
    fetch("/api/annotations")
      .then((r) => r.json())
      .then((d) => setAnnotations(d.items ?? []))
      .catch(() => {});
  }, []);

  // Existing point/building hit testing remains the single source of map selections.
  useEffect(() => {
    if (!explorerActive || !card || !explorePlaces.length) return;
    const place = resolveExplorePlace(card, explorePlaces);
    if (place) {
      setExploreSelection({ placeId: place.id, nonce: Date.now() });
      setCard(null);
    } else {
      // Uncatalogued polygons keep their original detail card and provenance.
      setExplorerActive(false);
      setUiMode("view");
    }
  }, [card, explorePlaces, explorerActive]);

  useEffect(() => {
    if (explorerActive && (evSel || noteSel || draft)) {
      setExplorerActive(false);
      setUiMode("view");
    }
  }, [explorerActive, evSel, noteSel, draft]);

  // 演示深链：?from=南大门&to=南二舍电动车充电棚 打开就预设好起终点，
  // pnpm demo 给的链接走这里，评委不用自己搜。
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const from = qs.get("from");
    const to = qs.get("to");
    const place = qs.get("place");
    // ?place=东九教学楼：直接打开这栋楼的卡片（演示与分享用）
    if (place) {
      (async () => {
        const r = await fetch(`/api/places?q=${encodeURIComponent(place)}`).then((x) => x.json());
        const p = (r.items ?? [])[0] as Place | undefined;
        if (!p) return;
        setUiMode("view");
        setCardTab(null);
        // 地点表里的 kind 是 OSM 原始值，卡片要的是分类；常见的几种映射一下
        const kindMap: Record<string, string> = {
          restaurant: "canteen",
          fast_food: "canteen",
          university: "college",
          dormitory: "dorm",
          library: "public",
          sports_centre: "sports",
          pitch: "sports",
          charging_station: "charging",
        };
        setCard({
          id: p.id,
          name: p.name,
          category: kindMap[p.kind] ?? p.kind,
          lng: p.lng,
          lat: p.lat,
        });
        map.current?.flyTo({ center: [p.lng, p.lat], zoom: 18, duration: 400 });
      })().catch(() => {});
    }
    if (!from && !to) return;
    setExplorerActive(false);
    setUiMode("nav");
    const resolve = async (q: string): Promise<Pt | null> => {
      // 本机记的车位不在 /api/places 里，深链里要单独认
      if (matchesMyCar(q)) {
        const car = loadMyCar(window.localStorage);
        if (car) return { lng: car.lng, lat: car.lat, label: MY_CAR_NAME };
      }
      const r = await fetch(`/api/places?q=${encodeURIComponent(q)}`).then((x) => x.json());
      const p = (r.items ?? [])[0] as Place | undefined;
      return p ? { lng: p.lng, lat: p.lat, label: p.name } : null;
    };
    (async () => {
      const [a, b] = await Promise.all([from ? resolve(from) : null, to ? resolve(to) : null]);
      if (a) setStart(a);
      if (b) setEnd(b);
    })().catch(() => {});
  }, []);

  const pick = (p: Place) => {
    const pt: Pt = { lng: p.lng, lat: p.lat, label: p.name };
    if (panel === "start") setStart(pt);
    else setEnd(pt);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 500 });
    setPanel(null);
    setQuery("");
    setResults([]);
  };

  // 「我的车」是这台设备上的私有记录，不进 /api/places，搜索时手动并到结果最前面
  const carHit: Place | null =
    myCar && matchesMyCar(query)
      ? { id: -1, name: MY_CAR_NAME, kind: "我记的车位", lng: myCar.lng, lat: myCar.lat }
      : null;
  const shown = carHit ? [carHit, ...results] : results;

  const rememberCar = () => {
    const c = map.current?.getCenter();
    if (!c) {
      setCarMsg("地图还没加载完，稍等一下");
      return;
    }
    const car: MyCar = {
      lng: c.lng,
      lat: c.lat,
      label: start?.label ? `${start.label} 附近` : "地图中心",
      at: new Date().toISOString(),
    };
    saveMyCar(window.localStorage, car);
    setMyCar(car);
    setCarMsg("记下了。之后搜「我的车」就能导航回来");
  };

  const goToCar = () => {
    if (!myCar) return;
    setEnd({ lng: myCar.lng, lat: myCar.lat, label: MY_CAR_NAME });
    setShowCar(false);
    map.current?.flyTo({ center: [myCar.lng, myCar.lat], zoom: 17, duration: 500 });
  };

  const forgetCar = () => {
    clearMyCar(window.localStorage);
    setMyCar(null);
    setCarMsg("已清掉这台设备上的车位记录");
  };

  const locate = (target: "start" | "end") => {
    if (!navigator.geolocation) {
      setError("这个浏览器不支持定位");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const [lng, lat] = gcj02ToWgs84(pos.coords.longitude, pos.coords.latitude);
        setLocating(false);
        if (boundary && !pointInPolygon([lng, lat], boundary.ring)) {
          setError("你现在不在校内");
          return;
        }
        const pt: Pt = { lng, lat, label: "我的位置" };
        if (target === "start") setStart(pt);
        else setEnd(pt);
        map.current?.flyTo({ center: [lng, lat], zoom: 17, duration: 600 });
      },
      () => {
        setError("拿不到定位权限");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const saveAnnotation = async () => {
    if (!draft || !draftName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/annotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: { kind: "point", lng: draft.lng, lat: draft.lat },
          category: draftCategory,
          name: draftName.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAnnotations((prev) => [...prev, data.item]);
        setDraft(null);
        setDraftName("");
        setAnnotating(false);
        setError(null);
      } else {
        setError(data.error ?? "标注没存上");
      }
    } catch {
      setError("标注没存上");
    } finally {
      setSaving(false);
    }
  };

  const renameAnnotation = async (id: string, name: string) => {
    const next = name.trim();
    if (!next) return;
    const res = await fetch(`/api/annotations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: next }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { annotation: Annotation };
    setAnnotations((list) => list.map((a) => (a.id === id ? data.annotation : a)));
    setAnnEdit(null);
  };

  const confirmAnnotation = async (id: string) => {
    try {
      const res = await fetch(`/api/annotations/${id}/confirm`, { method: "POST" });
      const data = await res.json();
      if (res.ok) setAnnotations((prev) => prev.map((a) => (a.id === id ? data.item : a)));
    } catch { /* 静默：确认失败不改本地状态 */ }
  };

  const deleteAnnotation = async (id: string) => {
    try {
      const res = await fetch(`/api/annotations/${id}`, { method: "DELETE" });
      if (res.ok) setAnnotations((prev) => prev.filter((a) => a.id !== id));
    } catch { /* 静默 */ }
  };

  if (mapError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-surface p-lg">
        <p className="max-w-[20rem] text-center text-text/70">{mapError}</p>
      </div>
    );
  }

  const snapMax = route ? Math.max(route.snapFrom, route.snapTo) : 0;

  const openMapTools = (mode: "nav" | "view" | "user" | "dev") => {
    setExplorerActive(false);
    setUiMode(mode);
    setDevMode(mode === "dev");
    setPanel(null);
    setShowLayers(mode === "view");
    setShowEvents(false);
    setShowCar(false);
    setShowList(false);
    setAnnotating(false);
    setCard(null);
    setEvSel(null);
    setNoteSel(null);
    setDraft(null);
    setDevForm(false);
  };

  const returnToExplore = () => {
    if (!exploreCatalogueReady.current) {
      setExploreLoadError("探索地点尚未加载，请重新加载页面。原地图工具仍可使用。");
      return;
    }
    setExplorerActive(true);
    setUiMode("view");
    setDevMode(false);
    setDevForm(false);
    setAnnotating(false);
    setDraft(null);
    setCard(null);
    setEvSel(null);
    setNoteSel(null);
    setShowEvents(false);
    setShowCar(false);
    setShowList(false);
    setPanel(null);
    setShowLayers(false);
    setStart(null);
    setEnd(null);
    setRoute(null);
    setError(null);
  };

  return (
    <div className="hustmap-game relative h-dvh w-full overflow-hidden bg-surface">
      {/* MapLibre 的 .maplibregl-map 是无层 CSS，优先级高于 Tailwind 的
          @layer utilities，会盖掉 absolute。定位交给外层。 */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>

      <ExplorerShell
        map={map.current}
        readyRevision={mapReady}
        places={explorePlaces}
        active={explorerActive}
        selectionRequest={exploreSelection}
        locating={locating}
        locationError={error}
        onLocate={() => locate("start")}
        onFit={() => {
          if (!boundary) return;
          map.current?.fitBounds([[boundary.view[0], boundary.view[1]], [boundary.view[2], boundary.view[3]]], {
            padding: { top: 110, bottom: 130, left: 24, right: 24 }, duration: 500,
          });
        }}
        onMapTools={openMapTools}
        onNavigate={(place) => {
          openMapTools("nav");
          setEnd({ lng: place.coordinates[0], lat: place.coordinates[1], label: place.name });
          if (!start) setPanel("start");
          setQuery("");
        }}
      />

      {!explorerActive && <>
      {exploreLoadError && <div role="status" className="absolute inset-x-md top-md z-40 max-h-[25dvh] overflow-y-auto rounded-md bg-surface p-sm text-sm text-text shadow-sm">
        {exploreLoadError} <button className="underline" onClick={() => window.location.reload()}>重新加载</button>
      </div>}
      <MapExploreEntry navigation={uiMode === "nav"} onExplore={returnToExplore} />

      {/* 顶部：起终点两个入口——只有导航模式才有，其它模式把纵向空间让出来 */}
      {uiMode === "nav" && (
      <div className="absolute inset-x-md top-md z-20 flex flex-col gap-sm">
        <div className="flex items-center gap-sm rounded-lg bg-surface/95 px-sm shadow-sm ring-1 ring-text/10 backdrop-blur">
          <button
            onClick={() => {
              setPanel(panel === "start" ? null : "start");
              setQuery("");
            }}
            className="flex h-11 min-w-0 flex-1 items-center gap-sm text-left"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
            <span className={`truncate text-sm ${start ? "text-text" : "text-text/40"}`}>
              {start?.label ?? "我的位置"}
            </span>
          </button>
          <button
            onClick={() => locate("start")}
            disabled={locating}
            aria-label="起点用我的位置"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-primary disabled:opacity-40"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
              <circle cx="12" cy="12" r="7.5" />
              <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <button
          onClick={() => {
            setPanel(panel === "end" ? null : "end");
            setQuery("");
          }}
          className="flex h-11 items-center gap-sm rounded-lg bg-surface/95 px-sm text-left shadow-sm ring-1 ring-text/10 backdrop-blur"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
          <span className={`truncate text-sm ${end ? "text-text" : "text-text/40"}`}>
            {end?.label ?? "去哪里"}
          </span>
        </button>

        {/* 搜索框：只在点开起点或终点时出现 */}
        {panel && (
          <div className="rounded-lg bg-surface shadow-lg ring-1 ring-text/10">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={panel === "start" ? "起点搜地点" : "终点搜地点"}
              className="h-11 w-full rounded-lg bg-transparent px-md text-base text-text outline-none placeholder:text-text/40"
            />
            {results.length > 0 && (
              <ul className="max-h-60 overflow-auto border-t border-text/10">
                {shown.map((p) => (
                  <li key={p.id}>
                    <button
                      onMouseDown={() => pick(p)}
                      className="flex w-full items-baseline gap-sm border-b border-text/5 px-md py-sm text-left last:border-b-0 active:bg-text/5"
                    >
                      <span className="truncate text-sm text-text">{p.name}</span>
                      <span className="shrink-0 text-xs text-text/40">
                        {fmtMeters(p.meters) ?? p.kind}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query && shown.length === 0 && (
              <p className="border-t border-text/10 px-md py-sm text-sm text-text/40">
                搜不到「{query}」
              </p>
            )}
          </div>
        )}
      </div>
      )}

      {/* 右侧工具：按模式只留下这一级用得上的那几个，不再一屏挂七个 */}
      <div className="absolute bottom-[calc(9rem+var(--map-safe-bottom))] right-md z-20 flex flex-col gap-sm">
        {uiMode === "view" && (
          <button
            onClick={() => {
              setShowEvents((v) => !v);
              setShowCar(false);
              setShowLayers(false);
              setShowList(false);
              setDevMode(false);
              setAnnotating(false);
            }}
            aria-label="活动"
            title="最近三天与将来要发生的事"
            className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
              showEvents ? "bg-primary text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16v14H4z" strokeLinejoin="round" />
              <path d="M4 10h16M9 3v4M15 3v4" strokeLinecap="round" />
              <circle cx="9" cy="14" r="1" fill="currentColor" stroke="none" />
              <circle cx="13" cy="14" r="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
        )}
        {uiMode === "user" && (
          <>
            <button
              onClick={() => {
                setShowCar((v) => !v);
                setCarMsg(null);
                setShowLayers(false);
                setShowList(false);
                setDevMode(false);
                setAnnotating(false);
              }}
              aria-label="我的车"
              title="记下我的车停在哪"
              className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
                showCar ? "bg-primary text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 16h14M6.5 16l1.2-4.2A2 2 0 0 1 9.6 10.3h4.8a2 2 0 0 1 1.9 1.5L17.5 16" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="7.5" cy="17.5" r="1.6" />
                <circle cx="16.5" cy="17.5" r="1.6" />
              </svg>
            </button>
            <button
              onClick={() => {
                setAnnotating((v) => !v);
                setDraft(null);
                setShowLayers(false);
              }}
              aria-label="添加标注"
              className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
                annotating ? "bg-danger text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Z" strokeLinejoin="round" />
                <path d="M12 8v5M9.5 10.5h5" strokeLinecap="round" />
              </svg>
            </button>
            <button
              onClick={() => { setShowList((v) => !v); setShowLayers(false); }}
              aria-label="标注列表"
              className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
                showList ? "bg-primary text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M8 6h13M8 12h13M8 18h13" strokeLinecap="round" />
                <circle cx="3.5" cy="6" r="1" fill="currentColor" stroke="none" />
                <circle cx="3.5" cy="12" r="1" fill="currentColor" stroke="none" />
                <circle cx="3.5" cy="18" r="1" fill="currentColor" stroke="none" />
              </svg>
            </button>
          </>
        )}
        <button
          onClick={() => setShowLayers((v) => !v)}
          aria-label="图层"
          className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
            showLayers ? "bg-primary text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
          }`}
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m12 3 9 5-9 5-9-5 9-5Z" strokeLinejoin="round" />
            <path d="m3 13 9 5 9-5" strokeLinejoin="round" />
          </svg>
        </button>
        {uiMode === "dev" && (
          <button
            onClick={() => {
              setDevMode((v) => !v);
              setDevPts([]);
              setDevMsg(null);
              setAnnotating(false);
              setShowLayers(false);
              setShowList(false);
            }}
            aria-label="开发者模式"
            title="开发者模式：点两个点画裁切线，把线以上部分裁掉"
            className={`flex h-10 w-10 items-center justify-center rounded-lg shadow-sm ring-1 ring-text/10 ${
              devMode ? "bg-danger text-primary-fg" : "bg-surface/95 text-text backdrop-blur"
            }`}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4l7 7M14.5 3.5a4.2 4.2 0 0 0 5.9 5.9L21 8l-1.4-1.4" strokeLinecap="round" />
              <path d="M4 20l6.5-6.5" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>

      {/* 活动与热帖：只读 /api/events（数据由 pnpm events:sync 生成）
          配色＝状态：红正在发生、橙三天内、蓝以后、紫已结束、青只有发布时间；
          没时间也能有条理：按状态分组 + 顶部筛选，不靠时间也能读 */}
      {showEvents && (() => {
        const now = Date.now();
        const ranked = [...events]
          .map((e) => ({ e, status: eventStatus(e, now) }))
          .sort((a, b) => statusRank(a.status) - statusRank(b.status)
            || Number(Boolean(b.e.place)) - Number(Boolean(a.e.place))
            || (b.e.start ?? b.e.publishTime).localeCompare(a.e.start ?? a.e.publishTime));
        const tone = (status: string) => (status === "live" ? colors.act_live
          : status === "soon" ? colors.act_soon
          : status === "later" ? colors.primary
          : status === "done" ? colors.act_past
          : colors.act_none);
        const filters: { key: EvFilter; label: string }[] = [
          { key: "all", label: `全部 ${ranked.length}` },
          { key: "placed", label: `有地点 ${ranked.filter((r) => r.e.place).length}` },
          { key: "live", label: "正在发生" },
          { key: "soon", label: "三天内" },
          { key: "later", label: "以后" },
          { key: "done", label: "已结束" },
          { key: "none", label: "没写时间" },
        ];
        const rows = ranked.filter((r) => {
          if (evFilter === "all") return true;
          if (evFilter === "placed") return Boolean(r.e.place);
          if (evFilter === "none") return r.status === "unknown";
          return r.status === evFilter;
        });
        const groups: { key: string; title: string; rows: typeof ranked }[] = [
          { key: "live", title: "正在发生", rows: rows.filter((r) => r.status === "live") },
          { key: "soon", title: "三天内", rows: rows.filter((r) => r.status === "soon") },
          { key: "later", title: "以后", rows: rows.filter((r) => r.status === "later") },
          { key: "done", title: "已经结束", rows: rows.filter((r) => r.status === "done") },
          { key: "unknown", title: "没写时间的帖子", rows: rows.filter((r) => r.status === "unknown") },
        ].filter((g) => g.rows.length > 0);
        return (
          <div className={`absolute bottom-[calc(9rem+var(--map-safe-bottom))] right-16 z-30 w-[24rem] rounded-lg bg-surface shadow-lg ring-1 ring-text/10 ${PANEL_SCROLL}`}>
            <div className="px-sm pb-xs pt-sm">
              <p className="text-xs text-text/50">活动与热帖 · {events.length} 条</p>
              {events.length === 0 && <p className="text-[11px] text-text/40">先跑 pnpm events:sync</p>}
              <div className="mt-xs flex flex-wrap gap-x-xs gap-y-1">
                {filters.map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setEvFilter(f.key)}
                    className={`rounded-full px-2 py-[2px] text-[11px] ${
                      evFilter === f.key ? "bg-text text-primary-fg" : "bg-text/6 text-text/60"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            {groups.map((g) => (
              <div key={g.key}>
                <p className="sticky top-0 z-10 border-t border-text/10 bg-surface px-sm py-xs text-[11px] text-text/40">
                  <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle"
                    style={{ background: tone(g.rows[0].status) }} />
                  {g.title} · {g.rows.length}
                </p>
                <ul>
                  {g.rows.map(({ e, status }) => (
                    <li key={e.id}>
                      <button
                        onClick={() => {
                          setEvSel(e);
                          if (e.place) {
                            map.current?.flyTo({
                              center: [e.place.lng, e.place.lat],
                              zoom: Math.max(map.current.getZoom(), 16),
                            });
                          }
                        }}
                        className="flex w-full items-start gap-sm border-b border-text/5 px-sm py-xs text-left last:border-b-0 active:bg-text/5"
                      >
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: tone(status) }} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-snug text-text">
                            {e.title?.trim() || e.excerpt.slice(0, 26) || "（只有图片）"}
                          </span>
                          <span className="mt-[2px] block text-xs text-text/45">
                            {e.place ? `📍${e.place.name}` : "没落到地点"}
                            {e.room ? ` ${e.room}` : ""}
                            {formatEventTime(e) ? ` · ${formatEventTime(e)}` : ""}
                          </span>
                          {e.timeKind !== "explicit" && (
                            <span className="mt-[2px] block text-[11px] text-text/35">
                              {TIME_KIND_LABEL[e.timeKind]}
                              {e.source === "badminton" ? " · 羽球场地" : " · 热帖"}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {rows.length === 0 && (
              <p className="px-sm py-md text-center text-xs text-text/40">这个筛选下没有内容</p>
            )}
          </div>
        );
      })()}

      {/* 我的车：只记在这台设备，不联网 */}
      {showCar && (
        <div className={`absolute bottom-[calc(9rem+var(--map-safe-bottom))] right-16 z-30 w-[22rem] rounded-lg bg-surface p-sm shadow-lg ring-1 ring-text/10 ${PANEL_SCROLL}`}>
          <p className="px-sm pb-xs text-xs text-text/50">我的车 · 只记在这台设备</p>
          {myCar ? (
            <>
              <p className="px-sm text-sm leading-relaxed">
                记在 {myCar.label || "地图中心"}
                {fmtWhen(myCar.at) && `，${fmtWhen(myCar.at)}`}
              </p>
              <p className="px-sm pt-xs text-xs text-text/50">
                {myCar.lat.toFixed(5)}, {myCar.lng.toFixed(5)} · 不上传，清掉就没了
              </p>
              <div className="flex gap-sm px-sm pt-sm">
                <button
                  onClick={goToCar}
                  className="flex-1 rounded-md bg-primary px-sm py-sm text-sm text-primary-fg"
                >
                  导航到我的车
                </button>
                <button
                  onClick={rememberCar}
                  className="rounded-md px-sm py-sm text-sm ring-1 ring-text/15"
                >
                  改记在这里
                </button>
                <button
                  onClick={forgetCar}
                  className="rounded-md px-sm py-sm text-sm text-danger ring-1 ring-danger/30"
                >
                  清掉
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="px-sm text-sm leading-relaxed">
                把地图挪到你停车的位置，点下面按钮记下来。之后搜「我的车」就能导航回来。
              </p>
              <div className="px-sm pt-sm">
                <button
                  onClick={rememberCar}
                  className="w-full rounded-md bg-primary px-sm py-sm text-sm text-primary-fg"
                >
                  把车记在这里
                </button>
              </div>
              <p className="px-sm pt-xs text-xs text-text/50">屏幕中心＝记录位置</p>
            </>
          )}
          {carMsg && <p className="px-sm pt-sm text-xs text-primary">{carMsg}</p>}
        </div>
      )}

      {/* 开发者模式的功能选择：跟「步行/骑车/校车」同一层级的一排大按钮，
          不再塞进面板里的几个小标签 */}
      {uiMode === "dev" && (
        <div className="absolute inset-x-0 bottom-[calc(4.5rem+var(--map-safe-bottom))] z-20 max-h-[20dvh] overflow-y-auto rounded-t-xl bg-surface px-md pb-md pt-md shadow-lg">
          <div className="mx-auto flex max-w-[40rem] gap-xs rounded-lg bg-text/5 p-xs">
            {([
              ["cut", `裁剪${devWhere?.saved ? ` ${devWhere.saved}` : ""}`],
              ["place", `地点${devEdits.length ? ` ${devEdits.length}` : ""}`],
              ["building", "建筑"],
              ["label", "显示"],
              ["form", "表单"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  if (key === "form") {
                    setDevForm(true);
                    return;
                  }
                  setDevTab(key);
                }}
                className={`flex-1 rounded-md py-md text-base ${
                  key === "form"
                    ? "text-text/60"
                    : devTab === key
                      ? "bg-text text-primary-fg shadow-sm"
                      : "text-text/60"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 开发者模式面板：只剩当前这一页的内容 */}
      {devMode && (
        <div className={`absolute bottom-[calc(11rem+var(--map-safe-bottom))] right-16 z-30 w-[26rem] rounded-lg bg-surface p-sm shadow-lg ring-1 ring-text/10 max-h-[calc(100dvh-12rem-var(--map-safe-bottom))] overflow-y-auto`}>
          <div className="flex items-baseline justify-between px-sm pb-xs">
            <p className="text-xs text-text/50">
              开发者模式{devQueue.length ? ` · 待保存 ${devQueue.length}` : ""}
              {devWhere && ` · 写进 ${devWhere.root}/campus/`}
            </p>
          </div>
          {devTab === "cut" && (
            <>
              <p className="px-sm text-sm leading-relaxed">
                在地图上点两个点。红线<b>以上</b>、两点经度之间的区域会从校园数据里裁掉，其余不动。
              </p>
              <ul className="mt-xs space-y-1 px-sm text-xs text-text/60">
                {devPts.map((pt, i) => (
                  <li key={i}>
                    点 {i + 1}：{pt[0].toFixed(5)}, {pt[1].toFixed(5)}
                  </li>
                ))}
                {devPts.length === 0 && <li>还没点第一个点</li>}
                {devPts.length === 1 && <li>再点一个点，两个点要左右分开</li>}
              </ul>
              <div className="flex gap-sm px-sm pt-sm">
                <button
                  onClick={applyDevCut}
                  disabled={devPts.length !== 2 || devBusy || Boolean(devMsg?.includes("刷新中"))}
                  className="flex-1 rounded-md bg-danger px-sm py-sm text-sm text-primary-fg disabled:opacity-40"
                >
                  {devBusy ? "重建中…" : "应用裁剪"}
                </button>
                <button
                  onClick={() => {
                    setDevPts([]);
                    setDevMsg(null);
                  }}
                  className="rounded-md px-sm py-sm text-sm ring-1 ring-text/15"
                >
                  重来
                </button>
              </div>
            </>
          )}

          {devTab === "place" && (
            <>
              <p className="px-sm text-sm leading-relaxed">
                这一页只管「点」：充电桩、快递点、校车站、打印店、店门口这类单点。楼在旁边的「建筑」页。
              </p>
              <div className="flex items-center gap-sm px-sm pt-xs">
                <button
                  onClick={() => {
                    setDevBoxOn((v) => !v);
                    setDevMulti([]);
                    setDevMsg(null);
                  }}
                  className={`rounded-md px-sm py-xs text-xs ${
                    devBoxOn ? "bg-primary text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                  }`}
                >
                  {devBoxOn ? "框选中：在地图上拖一个矩形" : "框选多个点"}
                </button>
              </div>

              <div className="mt-sm border-t border-text/10 px-sm pt-sm">
                <div className="flex items-center gap-sm">
                  <button
                    onClick={() => {
                      setDevAdd((a) => ({ on: !a.on, at: a.on ? null : a.at, name: a.name, cat: a.cat }));
                      setDevMsg(null);
                    }}
                    className={`rounded-md px-sm py-xs text-xs ${
                      devAdd.on ? "bg-primary text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                    }`}
                  >
                    {devAdd.on ? "新增中：点地图选位置" : "新增一个点"}
                  </button>
                  {devAdd.on && (
                    <span className="text-xs text-text/50">
                      {devAdd.at ? `${devAdd.at[0].toFixed(5)}, ${devAdd.at[1].toFixed(5)}` : "还没点位置"}
                    </span>
                  )}
                </div>
                {devAdd.on && (
                  <div className="mt-xs space-y-xs">
                    <input
                      value={devAdd.name}
                      onChange={(e) => setDevAdd((a) => ({ ...a, name: e.target.value }))}
                      placeholder="这里叫什么（如：韵苑三栋菜鸟驿站）"
                      className="w-full rounded-md px-xs py-xs text-xs ring-1 ring-text/15"
                    />
                    <div className="flex flex-wrap gap-xs">
                      {POI_CATEGORIES.map((c) => (
                        <button
                          key={c}
                          onClick={() => setDevAdd((a) => ({ ...a, cat: c }))}
                          className={`rounded px-xs py-1 text-xs ${
                            devAdd.cat === c ? "bg-primary text-primary-fg" : "ring-1 ring-text/15 text-text/60"
                          }`}
                        >
                          {POI_LABELS[c]}
                        </button>
                      ))}
                    </div>
                    <button
                      disabled={!devAdd.at || !devAdd.name.trim()}
                      onClick={() => {
                        const at = devAdd.at;
                        if (!at || !devAdd.name.trim()) return;
                        setDevQueue((q) => [
                          ...q,
                          {
                            kind: "edit",
                            key: `add-${Date.now()}`,
                            label: `新增「${devAdd.name.trim()}」（${POI_LABELS[devAdd.cat as PoiCategory]}）`,
                            entry: {
                              action: "add",
                              name: devAdd.name.trim(),
                              coords: at,
                              category: devAdd.cat,
                            },
                          },
                        ]);
                        setDevAdd({ on: false, at: null, name: "", cat: "parcel" });
                        setDevMsg("已加入待保存");
                      }}
                      className="w-full rounded-md bg-primary px-sm py-xs text-xs text-primary-fg disabled:opacity-40"
                    >
                      加入待保存
                    </button>
                  </div>
                )}
              </div>

              {devMulti.length > 0 && (
                <div className="mt-xs rounded-lg bg-text/[0.03] px-sm py-sm">
                  <p className="text-xs text-text/70">框到 {devMulti.length} 个点</p>
                  <p className="max-h-24 overflow-auto text-xs text-text/50">
                    {devMulti.map((p) => p.name || p.id).join("、")}
                  </p>
                  <div className="flex gap-sm pt-xs">
                    <button
                      onClick={() => submitMulti("delete")}
                      className="rounded-md px-sm py-xs text-xs text-danger ring-1 ring-danger/40"
                    >
                      删除这 {devMulti.length} 个
                    </button>
                    <button
                      onClick={() => submitMulti("hide")}
                      className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15"
                    >
                      隐藏这 {devMulti.length} 个
                    </button>
                  </div>
                </div>
              )}

              {devSel && devSel.type === "place" ? (
                <div className="mt-sm px-sm">
                  <p className="text-xs text-text/50">
                    地点{devSel.category && ` · ${POI_LABELS[devSel.category as PoiCategory] ?? devSel.category}`} · id{" "}
                    {devSel.id || "（无）"}
                  </p>
                  <p className="pb-xs text-sm">现在叫「{devSel.name || "未命名"}」</p>
                  <div className="space-y-xs">
                    <input
                      value={devName}
                      onChange={(ev) => setDevName(ev.target.value)}
                      placeholder="新名字（不改就留原样）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <p className="pt-xs text-xs text-text/50">归类</p>
                    <div className="flex flex-wrap gap-xs">
                      {POI_CATEGORIES.map((c) => (
                        <button
                          key={c}
                          onClick={() => setDevPoiCat(c)}
                          className={`rounded-md px-xs py-xs text-xs ${
                            devPoiCat === c ? "bg-text text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                          }`}
                        >
                          {POI_LABELS[c]}
                        </button>
                      ))}
                    </div>
                    <input
                      value={devNote}
                      onChange={(ev) => setDevNote(ev.target.value)}
                      placeholder="备注：具体情况（可空）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                  </div>
                  <div className="mt-sm rounded-md bg-text/[0.03] px-sm py-sm">
                    <p className="text-xs text-text/50">
                      位置
                      {devPos.from
                        ? ` · 现在 ${devPos.from[0].toFixed(5)}, ${devPos.from[1].toFixed(5)}`
                        : ""}
                    </p>
                    {devPos.to && (
                      <p className="text-xs text-primary">
                        移到 {devPos.to[0].toFixed(5)}, {devPos.to[1].toFixed(5)}
                      </p>
                    )}
                    {devPos.from && (
                      <p className="mt-xs text-xs text-text/60">地图上那个蓝点可以直接拖动；拖完点「保存」。</p>
                    )}
                  </div>
                  <button
                    onClick={submitSave}
                    disabled={devBusy}
                    className="mt-sm w-full rounded-md bg-primary px-sm py-sm text-sm text-primary-fg disabled:opacity-40"
                  >
                    保存
                  </button>
                  <div className="flex gap-sm pt-sm">
                    <button
                      onClick={() => submitEdit("hide")}
                      disabled={devBusy}
                      className="flex-1 rounded-md px-sm py-sm text-sm ring-1 ring-text/15 disabled:opacity-40"
                    >
                      隐藏
                    </button>
                    <button
                      onClick={() => submitEdit("delete")}
                      disabled={devBusy}
                      className="flex-1 rounded-md px-sm py-sm text-sm text-danger ring-1 ring-danger/40 disabled:opacity-40"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ) : (
                <p className="px-sm pt-sm text-xs text-text/50">还没选中点，先在地图上点一下某个点。</p>
              )}

              {devEdits.length > 0 && (
                <div className="mt-sm border-t border-text/10 pt-sm">
                  <p className="px-sm text-xs text-text/50">已做的修订 {devEdits.length} 条</p>
                  <ul className="max-h-40 space-y-1 overflow-auto px-sm pt-xs">
                    {devEdits.map((e, i) => (
                      <li key={i} className="flex items-center justify-between gap-sm text-xs">
                        <span className="truncate text-text/70">
                          {e.action === "rename"
                            ? `改名 ${e.target.name ?? e.target.id} → ${e.to}`
                            : e.action === "set"
                              ? `改属性 ${e.target.name ?? e.target.id}${[
                                  e.category
                                    ? `归类 ${CATEGORY_LABELS[e.category as Category] ?? e.category}`
                                    : "",
                                  e.tags ? Object.entries(e.tags).map(([k, v]) => `${k}=${v}`).join(" ") : "",
                                  e.note ? "有备注" : "",
                                  e.move ? "移了位置" : "",
                                ]
                                  .filter(Boolean)
                                  .map((x) => ` · ${x}`)
                                  .join("")}`
                              : `${e.action === "hide" ? "隐藏" : "删除"} ${e.target.name ?? e.target.id}`}
                        </span>
                        <button
                          onClick={() => undoEdit(i, e.ts)}
                          disabled={devBusy}
                          className="shrink-0 text-text/40 underline disabled:opacity-40"
                        >
                          撤销
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          {devTab === "building" && (
            <>
              <p className="px-sm text-sm leading-relaxed">
                这一页只管「楼」：点轮廓选中一栋，或者框选一片建筑、统一起一个名字（大片建筑共用一个名字）。
              </p>
              <div className="flex items-center gap-sm px-sm pt-xs">
                <button
                  onClick={() => {
                    setBldBoxOn((v) => !v);
                    setBldMulti([]);
                    setDevMsg(null);
                  }}
                  className={`rounded-md px-sm py-xs text-xs ${
                    bldBoxOn ? "bg-primary text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                  }`}
                >
                  {bldBoxOn ? "框选中：在地图上拖一个矩形" : "框选多栋楼"}
                </button>
                <button
                  onClick={() => setDevUnnamed((v) => !v)}
                  className={`rounded-md px-sm py-xs text-xs ${
                    devUnnamed ? "bg-primary text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                  }`}
                >
                  {devUnnamed ? "只看无名楼（开）" : "只看无名楼"}
                </button>
              </div>

              {bldMulti.length > 0 && (
                <div className="mt-sm rounded-lg bg-text/[0.03] px-sm py-sm">
                  <p className="text-xs text-text/70">框到 {bldMulti.length} 栋楼</p>
                  <p className="max-h-24 overflow-auto text-xs text-text/50">
                    {bldMulti.map((b) => b.name || b.id).join("、")}
                  </p>
                  <div className="mt-xs space-y-xs">
                    <input
                      value={bldName}
                      onChange={(ev) => setBldName(ev.target.value)}
                      placeholder={`统一叫什么叫（如：韵苑学生公寓；留空则只改下面的属性）`}
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <div className="flex flex-wrap gap-xs">
                      {CATEGORIES.map((c) => (
                        <button
                          key={c}
                          onClick={() => setBldCat((v) => (v === c ? "" : c))}
                          className={`rounded-md px-xs py-xs text-xs ${
                            bldCat === c ? "bg-text text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                          }`}
                        >
                          {CATEGORY_LABELS[c]}
                        </button>
                      ))}
                    </div>
                    <input
                      value={bldCollege}
                      onChange={(ev) => setBldCollege(ev.target.value)}
                      placeholder="所属院系 / 单位（可空）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <input
                      value={bldNote}
                      onChange={(ev) => setBldNote(ev.target.value)}
                      placeholder="备注（可空）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <button
                      onClick={submitBuildingBatch}
                      disabled={devBusy}
                      className="w-full rounded-md bg-primary px-sm py-sm text-sm text-primary-fg disabled:opacity-40"
                    >
                      把这 {bldMulti.length} 栋加进待保存
                    </button>
                  </div>
                </div>
              )}

              {devSel && devSel.type === "building" ? (
                <div className="mt-sm px-sm">
                  <p className="text-xs text-text/50">
                    建筑{devSel.category && ` · ${CATEGORY_LABELS[devSel.category as Category] ?? devSel.category}`} · id{" "}
                    {devSel.id || "（无）"}
                  </p>
                  <p className="pb-xs text-sm">现在叫「{devSel.name || "未命名"}」</p>
                  <div className="space-y-xs">
                    <input
                      value={devName}
                      onChange={(ev) => setDevName(ev.target.value)}
                      placeholder="新名字（不改就留原样）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <p className="pt-xs text-xs text-text/50">归类（决定地图上的颜色和图例）</p>
                    <div className="flex flex-wrap gap-xs">
                      {CATEGORIES.map((c) => (
                        <button
                          key={c}
                          onClick={() => setDevCat(c)}
                          className={`rounded-md px-xs py-xs text-xs ${
                            devCat === c ? "bg-text text-primary-fg" : "ring-1 ring-text/15 text-text/70"
                          }`}
                        >
                          {CATEGORY_LABELS[c]}
                        </button>
                      ))}
                    </div>
                    <input
                      value={devCollege}
                      onChange={(ev) => setDevCollege(ev.target.value)}
                      placeholder="所属院系 / 单位（可空）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                    <input
                      value={devNote}
                      onChange={(ev) => setDevNote(ev.target.value)}
                      placeholder="备注：为什么这么归（可空）"
                      className="w-full rounded-md px-sm py-sm text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                    />
                  </div>
                  <div className="mt-sm px-sm">
                    <p className="text-xs text-text/50">
                      群组：一片建筑共用一个名字（比如整个「东二区」）。加入后这栋楼在图上只跟群组名走，
                      不再单独写自己的名字；搜索仍按它自己的名字。
                    </p>
                    <div className="mt-xs flex items-center gap-xs">
                      <input
                        list="dev-group-list"
                        value={devGroup}
                        onChange={(ev) => setDevGroup(ev.target.value)}
                        placeholder="群组名，如 东二区"
                        className="min-w-0 flex-1 rounded-md px-sm py-xs text-sm ring-1 ring-text/15 outline-none focus:ring-primary"
                      />
                      <datalist id="dev-group-list">
                        {devGroupNames.map((g) => (
                          <option key={g} value={g} />
                        ))}
                      </datalist>
                      <button
                        onClick={() => submitGroup(false)}
                        className="shrink-0 rounded-md px-sm py-xs text-xs ring-1 ring-text/15 text-text/70"
                      >
                        加入群组
                      </button>
                      {devSel.group && (
                        <button
                          onClick={() => submitGroup(true)}
                          className="shrink-0 rounded-md px-sm py-xs text-xs text-danger ring-1 ring-danger/40"
                        >
                          退出
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={submitSave}
                    disabled={devBusy}
                    className="mt-sm w-full rounded-md bg-primary px-sm py-sm text-sm text-primary-fg disabled:opacity-40"
                  >
                    保存
                  </button>
                  <div className="mt-xs flex items-center gap-sm">
                    <span className="text-xs text-text/50">楼名从几级开始显示</span>
                    {LABEL_STEPS.map((zoom, tier) => (
                      <button
                        key={zoom}
                        disabled={!devSel.name}
                        onClick={() => {
                          const name = devSel.name.trim();
                          if (!name) return;
                          setDevQueue((q) => [
                            ...q,
                            {
                              kind: "label",
                              key: `label-${Date.now()}-${q.length}`,
                              label: `${name} 的楼名从 ${zoom} 级显示`,
                              name,
                              tier: zoom,
                            },
                          ]);
                          setDevMsg(`已加入待保存：${name} 从 ${zoom} 级显示`);
                        }}
                        className="rounded-md px-xs py-xs text-xs ring-1 ring-text/15 text-text/70 disabled:opacity-40"
                      >
                        {zoom} 级
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-sm pt-sm">
                    <button
                      onClick={() => submitEdit("hide")}
                      disabled={devBusy}
                      className="flex-1 rounded-md px-sm py-sm text-sm ring-1 ring-text/15 disabled:opacity-40"
                    >
                      隐藏
                    </button>
                    <button
                      onClick={() => submitEdit("delete")}
                      disabled={devBusy}
                      className="flex-1 rounded-md px-sm py-sm text-sm text-danger ring-1 ring-danger/40 disabled:opacity-40"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ) : (
                <p className="px-sm pt-sm text-xs text-text/50">还没选中楼，先在地图上点一栋楼。</p>
              )}
            </>
          )}

          {devTab === "label" && (
            <>
              <p className="px-sm text-sm leading-relaxed">
                楼名什么时候出现，写在 campus/labels.yaml：哪一类在 13 / 15 / 17 / 19 级开始显示。
                同一档里名字抢位置时按重要度排序，主要教学楼、学院楼先冒出来。
              </p>
              <ul className="mt-xs space-y-1 px-sm text-xs text-text/60">
                <li>13 级：教学楼、学院楼、公共设施</li>
                <li>15 级：食堂、宿舍、体育场馆</li>
                <li>17 级：教职工住宅（喻园、高层小区）</li>
                <li>19 级：其他、以及所有没名字的楼</li>
              </ul>
              <div className="mt-sm border-t border-text/10 px-sm pt-sm">
                <p className="text-xs text-text/60">
                  单栋调整
                  {devSel?.name ? `「${devSel.name}」` : "（先在「建筑」页选中一栋楼）"}
                </p>
                <div className="mt-xs flex flex-wrap gap-xs">
                  {LABEL_STEPS.map((zoom) => (
                    <button
                      key={zoom}
                      disabled={!devSel?.name}
                      onClick={() => {
                        const name = devSel?.name?.trim();
                        if (!name) return;
                        setDevQueue((q) => [
                          ...q,
                          {
                            kind: "label",
                            key: `label-${name}-${zoom}-${Date.now()}`,
                            label: `「${name}」楼名 ${zoom} 级显示`,
                            name,
                            tier: zoom,
                          },
                        ]);
                        setDevMsg("已加入待保存");
                      }}
                      className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15 text-text/70 disabled:opacity-40"
                    >
                      {zoom} 级
                    </button>
                  ))}
                  <button
                    disabled={!devSel?.name}
                    onClick={() => {
                      const name = devSel?.name?.trim();
                      if (!name) return;
                      setDevQueue((q) => [
                        ...q,
                        {
                          kind: "label",
                          key: `label-${name}-reset-${Date.now()}`,
                          label: `「${name}」楼名恢复按类别`,
                          name,
                          tier: null,
                        },
                      ]);
                      setDevMsg("已加入待保存");
                    }}
                    className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15 text-text/70 disabled:opacity-40"
                  >
                    恢复默认
                  </button>
                </div>
              </div>
            </>
          )}

          {devQueue.length > 0 && (
            <div className="mt-sm border-t border-text/10 pt-sm">
              <p className="px-sm text-xs text-text/50">
                待保存 {devQueue.length} 条（还不影响地图，点保存才生效）
              </p>
              <ul className="max-h-32 space-y-1 overflow-auto px-sm pt-xs">
                {devQueue.map((item) => (
                  <li key={item.key} className="flex items-start justify-between gap-sm text-xs">
                    <span className="text-text/80">{item.label}</span>
                    <button
                      onClick={() => setDevQueue((q) => q.filter((x) => x.key !== item.key))}
                      className="shrink-0 text-text/40 hover:text-danger"
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-sm flex gap-sm px-sm">
            <button
              onClick={saveAll}
              disabled={devBusy || !devQueue.length}
              className="flex-1 rounded-md bg-danger px-sm py-sm text-sm text-primary-fg disabled:opacity-40"
            >
              {devBusy ? "保存中…" : `保存并刷新${devQueue.length ? `（${devQueue.length}）` : ""}`}
            </button>
            <button
              onClick={undoLast}
              disabled={devBusy || !devQueue.length}
              className="rounded-md px-sm py-sm text-sm ring-1 ring-text/15 disabled:opacity-40"
            >
              撤销上一步
            </button>
            <button
              onClick={() => {
                setDevQueue([]);
                setDevPts([]);
                setDevMsg("已丢掉待保存的改动");
              }}
              disabled={devBusy || !devQueue.length}
              className="rounded-md px-sm py-sm text-sm ring-1 ring-text/15 disabled:opacity-40"
            >
              丢弃
            </button>
          </div>
          <p className="px-sm pt-xs text-xs text-text/45">
            改多少次都行，最后点一次保存；保存时只重建一遍数据。
          </p>
          {devMsg && <p className="px-sm pt-xs text-xs text-danger">{devMsg}</p>}
        </div>
      )}

      {/* 表单模式：全屏一页把楼名层级过一遍。左边全部楼，右边改属性；不弹第二层 */}
      {devForm && (
        <div className="fixed inset-0 z-50 flex flex-col bg-surface">
          <div className="flex items-center gap-sm border-b border-text/10 px-md py-sm">
            <p className="text-sm text-text">
              建筑表单 · 显示 {formVisible.length} / 共 {formRows.length} 栋
            </p>
            {devQueue.length > 0 && (
              <span className="text-xs text-primary">待保存 {devQueue.length}</span>
            )}
            <div className="ml-auto flex items-center gap-sm">
              <button
                onClick={() => void saveAll()}
                disabled={devBusy || !devQueue.length}
                className="rounded-md bg-danger px-sm py-xs text-xs text-primary-fg disabled:opacity-40"
              >
                {devBusy ? "保存中…" : `保存并刷新${devQueue.length ? `（${devQueue.length}）` : ""}`}
              </button>
              <button
                onClick={undoLast}
                disabled={devBusy}
                className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15 disabled:opacity-40"
              >
                撤销上一步
              </button>
              <button
                onClick={() => setDevQueue([])}
                disabled={devBusy || !devQueue.length}
                className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15 disabled:opacity-40"
              >
                丢弃
              </button>
              <button
                onClick={() => setDevForm(false)}
                className="rounded-md px-sm py-xs text-xs ring-1 ring-text/15"
              >
                关闭
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-xs border-b border-text/10 px-md py-sm">
            <input
              value={formQ}
              onChange={(e) => setFormQ(e.target.value)}
              placeholder="搜楼名或 id"
              className="w-52 rounded-md px-sm py-xs text-sm ring-1 ring-text/15"
            />
            <button
              onClick={() => setFormCat("")}
              className={`rounded-md px-xs py-xs text-xs ring-1 ${
                formCat === "" ? "bg-primary text-primary-fg ring-primary" : "ring-text/15 text-text/70"
              }`}
            >
              全部类别
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setFormCat((v) => (v === c ? "" : c))}
                className={`flex items-center gap-xs rounded-md px-xs py-xs text-xs ring-1 ${
                  formCat === c ? "bg-primary/10 text-text ring-primary" : "ring-text/15 text-text/70"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-sm ring-1 ring-text/20"
                  style={{
                    background: CATEGORY_COLORS[c],
                    boxShadow: `inset 0 0 0 1.5px ${CATEGORY_LINES[c]}`,
                  }}
                />
                {CATEGORY_LABELS[c]}
              </button>
            ))}
            <span className="mx-xs h-4 w-px bg-text/15" />
            <button
              onClick={() => setFormTierFilter("")}
              className={`rounded-md px-xs py-xs text-xs ring-1 ${
                formTierFilter === "" ? "bg-primary text-primary-fg ring-primary" : "ring-text/15 text-text/70"
              }`}
            >
              全部层级
            </button>
            {[
              ...LABEL_STEPS.map((zoom, i) => [i, `${zoom} 级`]),
              [99, "不画"],
            ].map(([v, text]) => (
              <button
                key={String(v)}
                onClick={() => setFormTierFilter((cur) => (cur === v ? "" : (v as number)))}
                className={`rounded-md px-xs py-xs text-xs ring-1 ${
                  formTierFilter === v ? "bg-primary/10 text-text ring-primary" : "ring-text/15 text-text/70"
                }`}
              >
                {text}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-xs text-xs text-text/70">
              <input
                type="checkbox"
                checked={formUnnamed}
                onChange={(e) => setFormUnnamed(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              只看没名字的
            </label>
            <span className="mx-xs h-4 w-px bg-text/15" />
            {[
              ["priority", "按占位顺序"],
              ["name", "按名字"],
            ].map(([v, text]) => (
              <button
                key={v}
                onClick={() => setFormSort(v as "priority" | "name")}
                className={`rounded-md px-xs py-xs text-xs ring-1 ${
                  formSort === v ? "bg-primary/10 text-text ring-primary" : "ring-text/15 text-text/70"
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="sticky top-0 z-10 grid grid-cols-[1fr_5rem_4rem_4rem_13rem] gap-sm border-b border-text/10 bg-surface px-md py-xs text-xs text-text/50">
                <span>楼</span>
                <span>类别</span>
                <span>现在</span>
                <span>占位序</span>
                <span>设成</span>
              </div>
              {formVisible.length === 0 && (
                <p className="px-md py-md text-sm text-text/40">这个筛选下没有楼。</p>
              )}
              {formVisible.map((r) => {
                const t = pendingLabelTier.has(r.name) ? pendingLabelTier.get(r.name) : r.tier;
                const tierText =
                  t === 99
                    ? "不画"
                    : t !== null && t !== undefined && t in LABEL_MIN_ZOOM
                      ? `${LABEL_MIN_ZOOM[t as LabelTier]} 级`
                      : "—";
                const dirty = pendingLabelTier.has(r.name);
                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      setFormSel(r.id);
                      setFormCatE(r.category);
                      setFormCollege(r.college);
                      setFormNote(r.note);
                    }}
                    className={`grid cursor-pointer grid-cols-[1fr_5rem_4rem_4rem_13rem] items-center gap-sm border-b border-text/5 px-md py-xs text-sm ${
                      formSel === r.id ? "bg-primary/10" : "hover:bg-text/5"
                    }`}
                  >
                    <span className="truncate text-text">
                      {r.name || <span className="text-text/40">（无名）</span>}
                      {r.group && <span className="ml-xs text-xs text-text/40">群组 · {r.group}</span>}
                    </span>
                    <span className="truncate text-xs text-text/60">{CATEGORY_LABELS[r.category]}</span>
                    <span className={`text-xs ${dirty ? "text-primary" : "text-text/60"}`}>{tierText}</span>
                    <span className="text-xs tabular-nums text-text/40">{r.priority}</span>
                    <span className="flex gap-xs">
                      {LABEL_STEPS.map((zoom, tier) => [tier, String(zoom)]).map(([tier, text]) => (
                        <button
                          key={String(tier)}
                          onClick={(e) => {
                            e.stopPropagation();
                            queueLabel(r.name, tier as number);
                          }}
                          className={`rounded px-xs py-xs text-xs ring-1 ${
                            t === tier ? "bg-primary/10 text-text ring-primary" : "ring-text/15 text-text/70"
                          }`}
                        >
                          {text}
                        </button>
                      ))}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          queueLabel(r.name, null);
                        }}
                        className="rounded px-xs py-xs text-xs ring-1 ring-text/15 text-text/70"
                      >
                        按类别
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="w-80 shrink-0 overflow-y-auto border-l border-text/10 px-md py-sm">
              {formSelected ? (
                <>
                  <p className="text-sm text-text">{formSelected.name || "（无名）"}</p>
                  <p className="pb-sm text-xs text-text/40">{formSelected.id}</p>
                  {formSelected.group && (
                    <p className="pb-sm text-xs text-text/60">在群组「{formSelected.group}」里</p>
                  )}
                  <p className="pb-xs text-xs text-text/50">归类</p>
                  <div className="flex flex-wrap gap-xs pb-sm">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c}
                        onClick={() => setFormCatE(c)}
                        className={`rounded-md px-xs py-xs text-xs ring-1 ${
                          formCatE === c ? "bg-primary/10 text-text ring-primary" : "ring-text/15 text-text/70"
                        }`}
                      >
                        {CATEGORY_LABELS[c]}
                      </button>
                    ))}
                  </div>
                  <p className="pb-xs text-xs text-text/50">所属单位</p>
                  <input
                    value={formCollege}
                    onChange={(e) => setFormCollege(e.target.value)}
                    placeholder="例如 计算机科学与技术学院"
                    className="mb-sm w-full rounded-md px-sm py-xs text-sm ring-1 ring-text/15"
                  />
                  <p className="pb-xs text-xs text-text/50">备注</p>
                  <textarea
                    value={formNote}
                    onChange={(e) => setFormNote(e.target.value)}
                    rows={3}
                    className="mb-sm w-full rounded-md px-sm py-xs text-sm ring-1 ring-text/15"
                  />
                  <p className="mb-xs text-xs text-text/50">
                    占位顺序 {formSelected.priority}（越小越先摆，抢位置时更容易留下）
                  </p>
                  <div className="mb-sm flex gap-xs">
                    <button
                      onClick={() => queuePriority(formSelected, formSelected.priority - 300)}
                      className="flex-1 rounded-md px-sm py-xs text-xs ring-1 ring-text/15"
                    >
                      往前排
                    </button>
                    <button
                      onClick={() => queuePriority(formSelected, formSelected.priority + 300)}
                      className="flex-1 rounded-md px-sm py-xs text-xs ring-1 ring-text/15"
                    >
                      往后压
                    </button>
                    <button
                      onClick={() => queueClearPriority(formSelected)}
                      className="flex-1 rounded-md px-sm py-xs text-xs ring-1 ring-text/15"
                    >
                      恢复自动
                    </button>
                  </div>
                  <button
                    onClick={() =>
                      queueAttrs(formSelected, formCatE, formCollege, formNote)
                    }
                    className="w-full rounded-md bg-primary px-sm py-sm text-sm text-primary-fg"
                  >
                    保存这个楼的属性
                  </button>
                  <p className="pt-xs text-xs text-text/40">
                    层级改动在左边那一列点数字；这里管归类、所属、备注。都要点顶部「保存并刷新」才生效。
                  </p>
                </>
              ) : (
                <p className="text-sm text-text/40">点左边任意一栋楼，右边改它的属性。</p>
              )}
            </div>
          </div>

          {formMsg && (
            <p className="border-t border-text/10 px-md py-xs text-xs text-primary">{formMsg}</p>
          )}
        </div>
      )}

      {showLayers && (
        <div className={`absolute bottom-[calc(9rem+var(--map-safe-bottom))] right-16 z-30 w-44 rounded-lg bg-surface p-sm shadow-lg ring-1 ring-text/10 ${PANEL_SCROLL}`}>
          <p className="px-sm pb-xs text-xs text-text/50">图层</p>
          {allLayers().map((spec) => (
            <label
              key={spec.id}
              className="flex cursor-pointer items-center gap-sm rounded-md px-sm py-sm hover:bg-text/5"
            >
              <input
                type="checkbox"
                checked={visible[spec.id] !== false}
                onChange={(ev) => setVisible((v) => ({ ...v, [spec.id]: ev.target.checked }))}
                className="h-4 w-4 shrink-0 accent-primary"
              />
              <span className="text-sm text-text">{spec.label}</span>
            </label>
          ))}
          <PoiArtFilters value={poiFilter} onChange={setPoiFilter} />
          <p className="px-sm pb-xs pt-sm text-xs text-text/50">建筑分类（点一下只看这类）</p>
          <div className="flex flex-wrap gap-xs px-sm pb-sm">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                onClick={() => setCatFilter((f) => (f === c ? null : c))}
                className={`flex items-center gap-xs rounded-md px-xs py-xs text-xs ring-1 ${
                  catFilter === c ? "ring-primary bg-primary/10 text-text" : "ring-text/10 text-text/70"
                }`}
              >
                <span
                  className="h-3 w-3 rounded-sm"
                  style={{
                    background: CATEGORY_COLORS[c],
                    boxShadow: `inset 0 0 0 1.5px ${CATEGORY_LINES[c]}`,
                  }}
                />
                {CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 标注列表：确认与删除 */}
      {showList && (
        <div className={`absolute bottom-[calc(9rem+var(--map-safe-bottom))] right-16 z-30 w-64 rounded-lg bg-surface p-sm shadow-lg ring-1 ring-text/10 ${PANEL_SCROLL}`}>
          <p className="px-sm pb-xs text-xs text-text/50">标注（{annotations.length}）</p>
          {annotations.length === 0 && (
            <p className="px-sm py-sm text-sm text-text/40">还没有标注。点右侧图钉添加。</p>
          )}
          {annotations.map((a) => (
            <div key={a.id} className="border-b border-text/5 px-sm py-sm last:border-b-0">
              <div className="flex items-baseline gap-sm">
                <span className="truncate text-sm text-text">{a.name}</span>
                <span className="shrink-0 text-xs text-text/40">{a.category}</span>
              </div>
              {annEdit?.id === a.id && (
                <div className="mt-xs flex items-center gap-xs">
                  <input
                    value={annEdit.name}
                    onChange={(e) => setAnnEdit({ id: a.id, name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void renameAnnotation(a.id, annEdit.name);
                      if (e.key === "Escape") setAnnEdit(null);
                    }}
                    className="min-w-0 flex-1 rounded-md px-xs py-xs text-xs ring-1 ring-text/15"
                  />
                  <button
                    onClick={() => void renameAnnotation(a.id, annEdit.name)}
                    className="rounded-md bg-primary px-sm py-xs text-xs text-primary-fg"
                  >
                    保存
                  </button>
                </div>
              )}
              <div className="mt-xs flex items-center gap-sm">
                <button
                  onClick={() => confirmAnnotation(a.id)}
                  className="rounded-md bg-primary/10 px-sm py-xs text-xs text-primary"
                >
                  确认 {a.confirmations}
                </button>
                <button
                  onClick={() => setAnnEdit({ id: a.id, name: a.name })}
                  className="rounded-md px-sm py-xs text-xs text-text/60 ring-1 ring-text/15"
                >
                  改名
                </button>
                <button
                  onClick={() => deleteAnnotation(a.id)}
                  className="rounded-md px-sm py-xs text-xs text-danger"
                >
                  删除
                </button>
                <span className="ml-auto text-xs text-text/30">{a.author}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 建筑 / 生活点信息卡 */}
      {/* 活动卡：时间带着「有多可信」的标注，不把推算写成官方 */}
      {evSel && (
        <div className={`absolute inset-x-md top-32 z-40 rounded-lg bg-surface p-md shadow-lg ring-1 ring-text/10 ${CARD_SCROLL}`}>
          <div className="flex items-start gap-sm">
            <span className="mt-xs h-3 w-3 shrink-0 rounded-full ring-1 ring-text/20"
              style={{ background: eventStatus(evSel) === "live" ? colors.act_live
                : eventStatus(evSel) === "soon" ? colors.act_soon
                : eventStatus(evSel) === "later" ? colors.primary : colors.act_done }} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text">{evSel.title || "（没有标题）"}</p>
              <p className="mt-xs text-xs text-text/50">
                {evSel.place ? evSel.place.name : "没落到地点"}
                {evSel.room ? ` · ${evSel.room}` : ""}
                {formatEventTime(evSel) ? ` · ${formatEventTime(evSel)}` : ""}
              </p>
              <p className="mt-xs text-[11px] text-text/40">
                时间：{TIME_KIND_LABEL[evSel.timeKind]}
                {" · "}{evSel.source === "badminton" ? "羽球场地" : "Hustoday 热帖"}
                {evSel.publisher ? ` · ${evSel.publisher}` : ""}
                {" · "}把握 {Math.round(evSel.confidence * 100)}%
              </p>
              {evSel.excerpt && (
                <p className="mt-xs line-clamp-4 text-xs leading-relaxed text-text/60">{evSel.excerpt}</p>
              )}
              {evSel.timeKind !== "explicit" && (
                <p className="mt-xs text-[11px] text-text/35">
                  这个时间不是正文原话，别当官方报名时间用
                </p>
              )}
            </div>
            <button onClick={() => setEvSel(null)} aria-label="关闭" className="text-text/40">×</button>
          </div>
          {evSel.place && (
            <div className="mt-md flex gap-sm">
              <button
                onClick={() => {
                  const p = evSel.place as { lng: number; lat: number; name: string };
                  setEnd({ lng: p.lng, lat: p.lat, label: p.name });
                  setEvSel(null);
                }}
                className="flex-1 rounded-md bg-primary py-sm text-sm text-primary-fg"
              >
                导航到这个地点
              </button>
              <button
                onClick={() => {
                  const p = evSel.place as { lng: number; lat: number; name: string };
                  setStart({ lng: p.lng, lat: p.lat, label: p.name });
                  setEvSel(null);
                }}
                className="rounded-md border border-text/15 px-md py-sm text-sm text-text/70"
              >
                从这里出发
              </button>
            </div>
          )}
        </div>
      )}

      {/* 地点留言卡：热度按「不同的人」算，一个人刷十条不算热 */}
      {noteSel && (
        <div className={`absolute inset-x-md top-32 z-40 rounded-lg bg-surface p-md shadow-lg ring-1 ring-text/10 ${CARD_SCROLL}`}>
          <div className="flex items-start gap-sm">
            <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: colors.primary }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text">{noteSel.placeName}</p>
              <p className="text-xs text-text/50">这里的留言</p>
            </div>
            <button onClick={() => setNoteSel(null)} aria-label="关闭" className="text-text/40">×</button>
          </div>

          {/* 正文列表：谁说了一句什么，直接摆出来 */}
          <div className="mt-md max-h-64 space-y-sm overflow-y-auto">
            {placeNotes.length === 0 && (
              <p className="text-sm text-text/40">还没有人在这儿说过话。</p>
            )}
            {placeNotes
              .slice()
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((n) => (
                <div key={n.id} className="rounded-md bg-text/[0.03] px-sm py-xs">
                  <p className="text-sm text-text">{n.text}</p>
                  <p className="mt-xs text-[11px] text-text/40">
                    {n.author}
                    {" · "}
                    {new Date(n.createdAt).toLocaleString("zh-CN", {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              ))}
          </div>

          <div className="mt-md">
            {identity ? (
              <p className="mb-xs text-xs text-text/50">
                以 <span className="text-text">{identity.name}</span> 的身份发布
              </p>
            ) : (
              <p className="mb-xs text-xs text-text/50">
                还没有信息卡——先去「匹配」建一张，地图这边会直接用那张卡的身份。
              </p>
            )}
            <div className="flex gap-sm">
              <input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="贴一句：这里怎么样"
                maxLength={80}
                className="min-w-0 flex-1 rounded-md border border-text/15 px-sm py-xs text-xs"
              />
              <button
                disabled={!identity}
                onClick={async () => {
                  if (!noteText.trim()) {
                    setNoteMsg("写一句再说");
                    return;
                  }
                  if (!identity) {
                    setNoteMsg("先去「匹配」建信息卡");
                    return;
                  }
                  const r = await fetch("/api/notes", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      placeId: noteSel.placeId,
                      placeName: noteSel.placeName,
                      lng: noteSel.lng,
                      lat: noteSel.lat,
                      text: noteText,
                      author: identity.name,
                      authorId: identity.id,
                    }),
                  });
                  if (!r.ok) {
                    setNoteMsg("没贴上，再试一次");
                    return;
                  }
                  const data = (await r.json()) as { heat?: PlaceHeat[] };
                  setHeat(data.heat ?? []);
                  const mine = (data.heat ?? []).find((h) => h.placeId === noteSel.placeId);
                  if (mine) setNoteSel(mine);
                  setNoteText("");
                  setNoteMsg("贴上了");
                }}
                className="shrink-0 rounded-md bg-primary px-md py-xs text-xs text-primary-fg disabled:opacity-40"
              >
                贴一句
              </button>
            </div>
          </div>
          {noteMsg && <p className="mt-xs text-[11px] text-text/40">{noteMsg}</p>}
        </div>
      )}

      {card && (() => {
        // 楼卡片的 id 是 OSM 的 way/xxx，留言与活动用的是地点表里的数字 id，
        // 所以先按 id 对，再按同名对，最后按「同一小片地方」（经纬度 40 米内）对。
        const near = (p: { lng: number; lat: number }) =>
          Math.abs(p.lng - card.lng) < 0.00045 && Math.abs(p.lat - card.lat) < 0.00045;
        const placeEvents = events.filter(
          (e) =>
            e.place &&
            (String(e.place.id) === String(card.id) ||
              e.place.name === card.name ||
              near(e.place)),
        );
        const placeHeat =
          heat.find((h) => String(h.placeId) === String(card.id)) ??
          heat.find((h) => h.placeName === card.name) ??
          heat.find(near);
        // 留言正文：同一个地方的全部留言，新的在上
        const placeNotes = allNotes
          .filter(
            (n) =>
              String(n.placeId) === String(card.id) ||
              n.placeName === card.name ||
              near(n),
          )
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
        // 打开就跳到「有东西的那一页」：有留言看留言，只有活动看活动，都没有也停在留言页
        const activeTab: "events" | "notes" =
          cardTab ?? (placeNotes.length ? "notes" : placeEvents.length ? "events" : "notes");
        const noteCount = Math.max(placeNotes.length, placeHeat?.count ?? 0);
        const tabs: { key: "events" | "notes"; label: string }[] = [
          { key: "events", label: `活动 ${placeEvents.length}` },
          { key: "notes", label: `留言 ${noteCount}` },
        ];
        // 「到这里去」：切回导航模式、把这里当终点；没有起点就用当前视野中心
        const goHere = () => {
          const c = map.current?.getCenter();
          if (!start && c) setStart({ lng: c.lng, lat: c.lat, label: "当前视野中心" });
          setEnd({ lng: card.lng, lat: card.lat, label: card.name });
          setUiMode("nav");
          setCard(null);
          setEvSel(null);
          setNoteSel(null);
        };
        return (
        <div className={`absolute inset-x-md top-32 z-30 rounded-lg bg-surface p-md shadow-lg ring-1 ring-text/10 ${CARD_SCROLL}`}>
          <div className="flex items-start gap-sm">
            <span className="mt-xs h-3 w-3 shrink-0 rounded-sm ring-1 ring-text/20"
              style={{ background: (POI_CATEGORIES as readonly string[]).includes(card.category)
                ? POI_COLORS[card.category as PoiCategory]
                : CATEGORY_COLORS[(card.category as Category)] ?? CATEGORY_COLORS.other }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text">{card.name}</p>
              <p className="text-xs text-text/50">
                {(POI_CATEGORIES as readonly string[]).includes(card.category)
                  ? POI_LABELS[card.category as PoiCategory]
                  : CATEGORY_LABELS[(card.category as Category)] ?? "其他"}
                {card.tags?.college ? ` · ${card.tags.college}` : ""}
                {card.tags?.dorm ? ` · ${card.tags.dorm}` : ""}
              </p>
            </div>
            <button onClick={() => setCard(null)} aria-label="关闭" className="text-text/40">×</button>
          </div>
          <div className="mt-md flex gap-xs rounded-md bg-text/5 p-xs">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setCardTab(t.key)}
                className={`flex-1 rounded py-xs text-sm ${
                  activeTab === t.key ? "bg-surface text-text shadow-sm" : "text-text/55"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {activeTab === "events" && (
            <div className="mt-md space-y-xs">
              {placeEvents.length === 0 && (
                <p className="text-sm text-text/40">这地方最近没有抓到要办的活动。</p>
              )}
              {placeEvents.slice(0, 6).map((e) => (
                <button
                  key={e.id}
                  onClick={() => { setEvSel(e); setCard(null); }}
                  className="w-full rounded-md border border-text/10 px-sm py-xs text-left"
                >
                  <span className="block truncate text-sm text-text">
                    {e.title?.trim() || e.excerpt.slice(0, 26)}
                  </span>
                  <span className="text-xs text-text/50">
                    {formatEventTime(e) ?? TIME_KIND_LABEL[e.timeKind]}
                  </span>
                </button>
              ))}
              <button
                onClick={goHere}
                className="mt-sm w-full rounded-md border border-primary/40 py-xs text-sm text-primary"
              >
                到这里去
              </button>
            </div>
          )}
          {activeTab === "notes" && (
            <div className="mt-md">
              {placeNotes.length === 0 && (
                <p className="text-sm text-text/40">
                  {uiMode === "user" ? "还没人在这儿留过话，你可以来做第一个。" : "还没人在这儿留过话。"}
                </p>
              )}
              {placeNotes.length > 0 && (
                <ul className="max-h-56 space-y-xs overflow-y-auto">
                  {placeNotes.map((n) => (
                    <li key={n.id} className="rounded-md bg-text/[0.03] px-sm py-xs">
                      <p className="text-sm text-text">{n.text}</p>
                      <p className="mt-xs text-[11px] text-text/40">
                        {n.author || "匿名"} · {fmtWhen(n.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-sm flex gap-sm">
                <button
                  onClick={goHere}
                  className="flex-1 rounded-md border border-primary/40 py-xs text-sm text-primary"
                >
                  到这里去
                </button>
                {uiMode === "user" && (
                  <button
                    onClick={() => {
                      setNoteSel(placeHeat ?? {
                        placeId: Number(card.id),
                        placeName: card.name,
                        lng: card.lng,
                        lat: card.lat,
                        count: 0,
                        voices: 0,
                        tags: [],
                        hot: false,
                        latest: "",
                        latestAt: "",
                      });
                      setNoteText("");
                      setNoteMsg(null);
                      setCard(null);
                    }}
                    className="rounded-md bg-primary px-md py-xs text-sm text-primary-fg"
                  >
                    贴一句
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        );
      })()}

      {/* 框选矩形：像素坐标，和真正参与选中的包围盒完全一致 */}
      {boxRect && (
        <div
          className="pointer-events-none absolute z-20 border border-dashed border-primary bg-primary/10"
          style={{ left: boxRect.left, top: boxRect.top, width: boxRect.width, height: boxRect.height }}
        />
      )}

      {/* 鼠标经纬度读数 */}
      {cursor && (
        <div className="absolute bottom-[calc(4.5rem+var(--map-safe-bottom))] right-md z-10 rounded-md bg-surface/90 px-sm py-xs text-xs tabular-nums text-text/50 ring-1 ring-text/10">
          {cursor.lng.toFixed(5)}, {cursor.lat.toFixed(5)}
        </div>
      )}

      {annotating && !draft && (
        <div className="absolute inset-x-md top-32 z-20 rounded-lg bg-danger px-md py-sm text-sm text-primary-fg shadow-sm">
          点地图标位置
        </div>
      )}

      {draft && (
        <div className={`absolute inset-x-md top-32 z-30 rounded-lg bg-surface p-md shadow-lg ring-1 ring-text/10 ${CARD_SCROLL}`}>
          <p className="text-sm font-medium text-text">新标注</p>
          <select
            value={draftCategory}
            onChange={(e) => setDraftCategory(e.target.value)}
            className="mt-sm h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none"
          >
            {DEFAULT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="名称，如：韵苑 3 号车棚"
            className="mt-sm h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/40"
          />
          <div className="mt-md flex gap-sm">
            <button
              onClick={saveAnnotation}
              disabled={saving || !draftName.trim()}
              className="flex-1 rounded-md bg-primary py-sm text-sm text-primary-fg disabled:opacity-40"
            >
              {saving ? "保存中…" : "保存"}
            </button>
            <button
              onClick={() => {
                setDraft(null);
                setAnnotating(false);
              }}
              className="rounded-md border border-text/15 px-md py-sm text-sm text-text/70"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* 底部结果面板：只有导航模式才有；三种出行方式是三套路网 */}
      {/* 查看模式：没有起终点、没有我的位置，点到一个地方就看那里的信息、活动、留言 */}
      {uiMode === "view" && (
        <div className="absolute inset-x-md bottom-[calc(4.5rem+var(--map-safe-bottom))] z-20 rounded-lg bg-surface/95 px-md py-sm text-sm text-text/60 shadow-sm ring-1 ring-text/10 backdrop-blur">
          查看模式：点地图上的楼或点看这地方的信息、正在办的活动、别人留的话。右上角能看全部活动。
        </div>
      )}
      {uiMode === "user" && (
        <div className="absolute inset-x-md bottom-[calc(4.5rem+var(--map-safe-bottom))] z-20 rounded-lg bg-surface/95 px-md py-sm text-sm text-text/60 shadow-sm ring-1 ring-text/10 backdrop-blur">
          用户模式：记我的车、在地点贴一句话、给地图补标注。
        </div>
      )}

      {/* 四个模式：跟「步行/骑车/校车」同一层级的切换，不是塞进弹窗的小标签 */}
      <div className="map-mode-bar absolute inset-x-0 bottom-0 z-30 border-t border-text/10 bg-surface/95 pb-[var(--map-safe-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-[34rem]">
          {([
            ["nav", "导航"],
            ["view", "查看"],
            ["user", "用户"],
            ["dev", "开发者"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setUiMode(key);
                setDevMode(key === "dev");
                // 换模式就是换页面：上一级的卡片/弹层一律退掉
                setCard(null);
                setEvSel(null);
                setNoteSel(null);
                setDraft(null);
                if (key !== "view") setShowEvents(false);
                if (key !== "user") {
                  setShowCar(false);
                  setShowList(false);
                  setAnnotating(false);
                }
                setPanel(null);
                setShowLayers(false);
              }}
              className={`flex-1 py-md text-base ${
                uiMode === key
                  ? "border-t-2 border-primary font-semibold text-primary"
                  : "text-text/55"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {uiMode === "nav" && (
      <div className="absolute inset-x-0 bottom-[calc(4.5rem+var(--map-safe-bottom))] z-20 max-h-[42dvh] overflow-y-auto rounded-t-xl bg-surface px-md pb-md pt-md shadow-lg">
        <div className="flex gap-xs rounded-lg bg-text/5 p-xs">
          {([
            ["walk", "步行"],
            ["ride", "骑车"],
            ["bus", "校车"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTravel(key);
                if (key !== "bus") setMode(key);
              }}
              className={`flex-1 rounded-md py-sm text-base ${
                travel === key ? "bg-text text-primary-fg shadow-sm" : "text-text/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {travel === "bus" && (
          <p className="mt-md text-sm text-text/60">
            只看校车三条线路。站名与实地还没核准，这一步先当线路示意。
          </p>
        )}

        {travel !== "bus" && routing && <p className="mt-md text-sm text-text/50">正在算路…</p>}

        {route && !routing && (
          <div className="mt-md">
            <div className="flex items-baseline gap-sm">
              <span className="text-3xl font-semibold tabular-nums text-text">
                {Math.round(route.minutes)}
              </span>
              <span className="text-sm text-text/60">分钟</span>
              <span className="ml-auto text-sm tabular-nums text-text/50">
                {route.meters} 米
              </span>
            </div>
            {mode === "ride" && route.walkOnlyMeters > 0 && (
              <p className="mt-xs text-xs text-text/60">
                有 {route.walkOnlyMeters} 米要下车推（台阶或步行道）
              </p>
            )}
            {snapMax > SNAP_WARN && (
              <p className="mt-xs text-xs text-text/60">
                选点离最近的路 {snapMax} 米，路线从那条路算起
              </p>
            )}
          </div>
        )}

        {error && <p className="mt-md text-sm text-danger">{error}</p>}

        {travel !== "bus" && !start && !end && !error && (
          <p className="mt-md text-sm text-text/50">
            点「去哪里」搜终点，或直接点地图
          </p>
        )}

        {(start || end) && (
          <button
            onClick={() => {
              setStart(null);
              setEnd(null);
              setRoute(null);
              setError(null);
            }}
            className="mt-md w-full rounded-md border border-text/15 py-xs text-sm text-text/70"
          >
            清空
          </button>
        )}
      </div>
      )}
      </>}
    </div>
  );
}
