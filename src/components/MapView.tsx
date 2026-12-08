"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { gcj02ToWgs84, pointInPolygon } from "@/map/locate/geo";
import { allLayers, ROUTE_LAYERS } from "@/map/layers/registry";
import { DEFAULT_CATEGORIES, type Annotation } from "@/map/annotate/schema";

type Place = { id: number; name: string; kind: string; lng: number; lat: number };
type Pt = { lng: number; lat: number; label: string };
type Route = {
  coords: [number, number][];
  meters: number;
  minutes: number;
  snapFrom: number;
  snapTo: number;
};

// 校园边界来自 campus/boundary.json（OSM relation 10717498 的外环）。
// 矩形框会切掉边缘建筑，边缘位置也没法放大居中看，所以用真实多边形。
const STYLE = "https://tiles.openfreemap.org/styles/positron";
/** 吸附距离超过这个值就明说，别让用户以为路线真是从选点算起的 */
const SNAP_WARN = 80;

/** 鞋带公式算有向面积。正负表示环绕方向。 */
function signedArea(ring: [number, number][]): number {
  let s = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return s / 2;
}

type Boundary = {
  bbox: [number, number, number, number];
  /** 建筑范围。初始视角用它——校园北部是山，按边界取中心会落在山上。 */
  view: [number, number, number, number];
  margin: number;
  ring: [number, number][];
};

export default function MapView() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{ start?: maplibregl.Marker; end?: maplibregl.Marker }>({});

  const [start, setStart] = useState<Pt | null>(null);
  const [end, setEnd] = useState<Pt | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [routing, setRouting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [locating, setLocating] = useState(false);
  const [focused, setFocused] = useState(false);
  const [boundary, setBoundary] = useState<Boundary | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  /** 图层可见性。默认值来自注册表，用户在图层面板里改 */
  const [visible, setVisible] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(allLayers().map((l) => [l.id, l.defaultVisible])),
  );
  const [showLayers, setShowLayers] = useState(false);
  /** 标注模式：开了之后点地图是打标注，不是设起终点 */
  const [annotating, setAnnotating] = useState(false);
  const [draft, setDraft] = useState<{ lng: number; lat: number } | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftCategory, setDraftCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [draftNote, setDraftNote] = useState("");
  const [saving, setSaving] = useState(false);

  // 起点终点变了就重算
  useEffect(() => {
    if (!start || !end) {
      setRoute(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setRouting(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/route?from=${start.lng},${start.lat}&to=${end.lng},${end.lat}`,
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
  }, [start, end]);

  // 初始化地图。先拿边界，再建图：镜头范围、遮罩、点击判定都依赖它。
  useEffect(() => {
    if (!container.current || map.current) return;
    let cancelled = false;
    let instance: maplibregl.Map | null = null;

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
        m = new maplibregl.Map({
          container: container.current,
          style: STYLE,
          // 校园是横向的、手机是竖的，按整个校园适配会把校园挤在半屏。
          // 初始对准建筑范围的中心，让用户先看到建筑细节。
          center: [(bd.view[0] + bd.view[2]) / 2, (bd.view[1] + bd.view[3]) / 2],
          zoom: 15.4,
          // 镜头边界比校园大一圈：边缘的建筑要能拖到屏幕中央才看得清。
          // 校外内容由遮罩负责不显示，这里只管别拖到天边去。
          maxBounds: [w - bd.margin, s - bd.margin, e + bd.margin, n + bd.margin],
          attributionControl: false,
        });
      } catch {
        // WebGL 不可用时 MapLibre 会抛异常。不接住的话整个页面白屏。
        if (!cancelled) {
          setMapError("这个浏览器开不了 WebGL，地图画不出来。换用 Safari 或 Chrome 试试。");
        }
        return;
      }
      instance = m;
      if (process.env.NODE_ENV === "development") {
        (window as unknown as { __map?: maplibregl.Map }).__map = m;
      }

      m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    m.on("load", async () => {
      // 通用底图的建筑是综合过的灰块、楼名不渲染。藏掉它，用自己的轮廓。
      for (const l of m.getStyle().layers) {
        if (l.type === "fill" && l.id.includes("building")) {
          m.setLayoutProperty(l.id, "visibility", "none");
        }
      }

      // 图层由注册表声明，不写死在这里。加图层、调样式、默认可见性
      // 都只改 src/map/layers/registry.ts，这个组件不用动。
      await Promise.all(
        allLayers().map(async (spec) => {
          try {
            const data = await fetch(spec.dataUrl).then((r) => r.json());
            m.addSource(spec.id, { type: "geojson", data });
            for (const layer of spec.layers) {
              m.addLayer({
                ...layer,
                layout: {
                  ...layer.layout,
                  visibility: visible[spec.id] === false ? "none" : "visible",
                },
              });
            }
          } catch (e) {
            // 单个图层拉不到不影响其他图层和导航
            console.warn(`图层 ${spec.id} 加载失败`, e);
          }
        }),
      );

      // 标注图层：人补充的地点信息，OSM 里没有
      m.addSource("annotations", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      m.addLayer({
        id: "annotations-circle",
        type: "circle",
        source: "annotations",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 4, 17, 7, 19, 10],
          "circle-color": "#D92D20",
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
        },
      });
      m.addLayer({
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
          "text-color": "#D92D20",
          "text-halo-color": "#FFFFFF",
          "text-halo-width": 1.8,
        },
      });

      // 校外遮罩：整个世界减去校园，填成底色。
      // 边界是真实多边形，边缘建筑完整保留，不会被矩形切掉。
      //
      // 洞的环绕方向必须和外环相反。MapLibre 按环绕方向判断内外，
      // 同向时洞会被当成实心，整个校园都被填成底色。
      const world: [number, number][] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
      const hole = signedArea(world) > 0 === signedArea(bd.ring) > 0
        ? [...bd.ring].reverse()
        : bd.ring;
      m.addSource("mask", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "Polygon", coordinates: [world, hole] },
        },
      });
      m.addLayer({
        id: "mask-fill",
        type: "fill",
        source: "mask",
        paint: { "fill-color": "#F7F8FA", "fill-opacity": 1 },
      });

      m.addSource("route", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } },
      });
      for (const layer of ROUTE_LAYERS) m.addLayer(layer);
    });

      map.current = m;
    })();

    return () => {
      cancelled = true;
      instance?.remove();
      map.current = null;
    };
  }, []);

  // 点地图：依次设起点、终点
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const { lng, lat } = e.lngLat;
      // 地图有界：点在校外不响应。判定用真实边界多边形，不是矩形框，
      // 这样校园边缘的建筑照样点得到。
      if (!boundary || !pointInPolygon([lng, lat], boundary.ring)) return;

      if (annotating) {
        setDraft({ lng, lat });
        return;
      }

      const pt: Pt = { lng, lat, label: "地图上选的点" };
      if (!start) setStart(pt);
      else if (!end) setEnd(pt);
      else {
        setStart(pt);
        setEnd(null);
      }
    };
    m.on("click", onClick);
    return () => {
      m.off("click", onClick);
    };
  }, [start, end, boundary, annotating]);

  // 图层可见性跟着面板走
  useEffect(() => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    for (const spec of allLayers()) {
      for (const layer of spec.layers) {
        if (!m.getLayer(layer.id)) continue;
        m.setLayoutProperty(layer.id, "visibility", visible[spec.id] === false ? "none" : "visible");
      }
    }
  }, [visible]);

  // 标注画到地图上
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const src = m.getSource("annotations") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: annotations
        .filter((a) => a.target.kind === "point")
        .map((a) => ({
          type: "Feature" as const,
          properties: { id: a.id, name: a.name, category: a.category },
          geometry: {
            type: "Point" as const,
            coordinates: [(a.target as { lng: number; lat: number }).lng, (a.target as { lng: number; lat: number }).lat],
          },
        })),
    });
  }, [annotations]);

  // 拉标注
  useEffect(() => {
    fetch("/api/annotations")
      .then((r) => r.json())
      .then((d) => setAnnotations(d.items ?? []))
      .catch(() => {});
  }, []);

  // 起终点标记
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
    markers.current.start = start ? mk(start, "#2F6FED") : undefined;
    markers.current.end = end ? mk(end, "#D92D20") : undefined;
  }, [start, end]);

  // 画路线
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
    if (route && route.coords.length > 1) {
      const b = new maplibregl.LngLatBounds(route.coords[0], route.coords[0]);
      for (const c of route.coords) b.extend(c);
      m.fitBounds(b, {
        padding: { top: 100, bottom: 260, left: 40, right: 40 },
        duration: 600,
      });
    }
  }, [route]);

  // 搜地点
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setResults(data.items ?? []);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query]);

  const pick = (p: Place) => {
    const pt: Pt = { lng: p.lng, lat: p.lat, label: p.name };
    if (!start) setStart(pt);
    else setEnd(pt);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 500 });
    setQuery("");
    setResults([]);
    setFocused(false);
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setError("这个浏览器不支持定位");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // 手机 GPS 给的是 GCJ-02，底图是 WGS-84，不转偏 300-500 米
        const [lng, lat] = gcj02ToWgs84(pos.coords.longitude, pos.coords.latitude);
        setStart({ lng, lat, label: "我的位置" });
        map.current?.flyTo({ center: [lng, lat], zoom: 17, duration: 600 });
        setLocating(false);
      },
      () => {
        setError("拿不到定位权限");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const reset = () => {
    setStart(null);
    setEnd(null);
    setRoute(null);
    setError(null);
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
          note: draftNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAnnotations((prev) => [...prev, data.item]);
        setDraft(null);
        setDraftName("");
        setDraftNote("");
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

  /** 定位后直接打标注：站在车棚旁边标车棚，比在地图上找位置准 */
  const annotateHere = () => {
    if (!navigator.geolocation) {
      setError("这个浏览器不支持定位");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const [lng, lat] = gcj02ToWgs84(pos.coords.longitude, pos.coords.latitude);
        setLocating(false);
        setAnnotating(true);
        if (boundary && pointInPolygon([lng, lat], boundary.ring)) {
          setDraft({ lng, lat });
          map.current?.flyTo({ center: [lng, lat], zoom: 18, duration: 600 });
        } else {
          setError("你现在不在校内，没法标注");
        }
      },
      () => {
        setError("拿不到定位权限");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  if (mapError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-surface p-lg">
        <p className="max-w-[20rem] text-center text-text/70">{mapError}</p>
      </div>
    );
  }

  const snapMax = route ? Math.max(route.snapFrom, route.snapTo) : 0;

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-surface">
      {/* MapLibre 给容器加的 .maplibregl-map { position: relative } 是无层 CSS，
          优先级高于 Tailwind 的 @layer utilities，会盖掉 absolute。
          所以定位交给外层，内层只管撑满。 */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>

      {/* 搜索 */}
      <div className="absolute inset-x-md top-md z-20">
        <div className="flex items-center gap-sm rounded-lg bg-surface px-md shadow-lg ring-1 ring-text/10">
          <svg className="h-5 w-5 shrink-0 text-text/40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="搜地点：东九、韵苑、食堂"
            className="h-12 w-full bg-transparent text-base text-text outline-none placeholder:text-text/40"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="清空"
              className="shrink-0 text-text/40"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>

        {focused && results.length > 0 && (
          <ul className="mt-sm max-h-64 overflow-auto rounded-lg bg-surface shadow-lg ring-1 ring-text/10">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  onMouseDown={() => pick(p)}
                  className="flex w-full items-baseline gap-sm border-b border-text/5 px-md py-sm text-left last:border-b-0 active:bg-text/5"
                >
                  <span className="truncate text-base text-text">{p.name}</span>
                  <span className="shrink-0 text-xs text-text/40">{p.kind}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 右侧工具：定位、图层、标注 */}
      <div className="absolute right-md top-20 z-20 flex flex-col gap-sm">
        <button
          onClick={locate}
          disabled={locating}
          aria-label="用我的位置当起点"
          className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface shadow-lg ring-1 ring-text/10 active:bg-text/5 disabled:opacity-50"
        >
          <svg className="h-5 w-5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="7.5" />
            <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" strokeLinecap="round" />
          </svg>
        </button>

        <button
          onClick={() => setShowLayers((v) => !v)}
          aria-label="图层"
          className={`flex h-11 w-11 items-center justify-center rounded-lg shadow-lg ring-1 ring-text/10 ${
            showLayers ? "bg-primary text-primary-fg" : "bg-surface text-text active:bg-text/5"
          }`}
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m12 3 9 5-9 5-9-5 9-5Z" strokeLinejoin="round" />
            <path d="m3 13 9 5 9-5" strokeLinejoin="round" />
          </svg>
        </button>

        <button
          onClick={() => {
            setAnnotating((v) => !v);
            setDraft(null);
            setShowLayers(false);
          }}
          aria-label="添加标注"
          className={`flex h-11 w-11 items-center justify-center rounded-lg shadow-lg ring-1 ring-text/10 ${
            annotating ? "bg-danger text-primary-fg" : "bg-surface text-text active:bg-text/5"
          }`}
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Z" strokeLinejoin="round" />
            <path d="M12 8v5M9.5 10.5h5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* 图层面板 */}
      {showLayers && (
        <div className="absolute right-16 top-20 z-30 w-44 rounded-lg bg-surface p-sm shadow-xl ring-1 ring-text/10">
          <p className="px-sm pb-xs text-xs text-text/50">图层</p>
          {allLayers().map((spec) => (
            <label
              key={spec.id}
              className="flex cursor-pointer items-center gap-sm rounded-md px-sm py-sm hover:bg-text/5"
            >
              <input
                type="checkbox"
                checked={visible[spec.id] !== false}
                onChange={(e) =>
                  setVisible((v) => ({ ...v, [spec.id]: e.target.checked }))
                }
                className="h-4 w-4 accent-primary"
              />
              <span className="text-sm text-text">{spec.label}</span>
            </label>
          ))}
        </div>
      )}

      {/* 标注提示条 */}
      {annotating && !draft && (
        <div className="absolute inset-x-md top-20 z-20 flex items-center gap-sm rounded-lg bg-danger px-md py-sm text-primary-fg shadow-lg">
          <span className="text-sm">点地图标位置，或</span>
          <button
            onClick={annotateHere}
            disabled={locating}
            className="rounded-md bg-primary-fg/20 px-sm py-xs text-sm disabled:opacity-50"
          >
            {locating ? "定位中…" : "标我站的地方"}
          </button>
        </div>
      )}

      {/* 标注表单 */}
      {draft && (
        <div className="absolute inset-x-md top-20 z-30 rounded-lg bg-surface p-md shadow-xl ring-1 ring-text/10">
          <p className="text-sm font-medium text-text">新标注</p>
          <select
            value={draftCategory}
            onChange={(e) => setDraftCategory(e.target.value)}
            className="mt-sm h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none"
          >
            {DEFAULT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="名称，如：韵苑 3 号车棚"
            className="mt-sm h-10 w-full rounded-md border border-text/15 bg-surface px-sm text-sm text-text outline-none placeholder:text-text/40"
          />
          <input
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="备注，可选"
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

      {/* 底部面板：深墨色浮层，和浅色地图拉开层次 */}
      <div className="absolute inset-x-0 bottom-14 z-20 rounded-t-lg bg-text px-md pb-md pt-md text-primary-fg shadow-2xl">
        <div className="mx-auto mb-md h-1 w-9 rounded-sm bg-primary-fg/25" />

        {/* 起终点：地铁线路图式，竖线连接 */}
        <div className="relative pl-6">
          <span className="absolute left-1 top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
          <span className="absolute left-[11px] top-4 h-[calc(100%-1.5rem)] w-0.5 bg-primary-fg/25" />
          <span className="absolute bottom-1.5 left-1 h-2.5 w-2.5 rounded-full bg-danger" />
          <p className="truncate text-sm text-primary-fg/90">
            {start?.label ?? "点地图或搜地点设起点"}
          </p>
          <p className="mt-md truncate text-sm text-primary-fg/90">
            {end?.label ?? "再点一下设终点"}
          </p>
        </div>

        {routing && (
          <p className="mt-md border-t border-primary-fg/15 pt-md text-sm text-primary-fg/60">
            正在算路…
          </p>
        )}

        {route && !routing && (
          <div className="mt-md border-t border-primary-fg/15 pt-md">
            <div className="flex items-baseline gap-sm">
              <span className="text-4xl font-semibold tabular-nums tracking-tight">
                {route.minutes}
              </span>
              <span className="text-sm text-primary-fg/70">分钟</span>
              <span className="ml-auto text-sm tabular-nums text-primary-fg/60">
                {route.meters} 米
              </span>
            </div>
            {snapMax > SNAP_WARN && (
              <p className="mt-xs text-xs leading-relaxed text-primary-fg/60">
                选点离最近的路有 {snapMax} 米，路线从那条路算起，实际会多走一段。
              </p>
            )}
          </div>
        )}

        {error && (
          <p className="mt-md border-t border-primary-fg/15 pt-md text-sm text-danger">
            {error}
          </p>
        )}

        {(start || end) && (
          <button
            onClick={reset}
            className="mt-md w-full rounded-md bg-primary-fg/10 py-sm text-sm text-primary-fg/80 active:bg-primary-fg/20"
          >
            重新选点
          </button>
        )}
      </div>
    </div>
  );
}
