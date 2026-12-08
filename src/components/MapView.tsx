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
const SNAP_WARN = 80;

function signedArea(ring: [number, number][]): number {
  let s = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return s / 2;
}

/**
 * 校外遮罩：把校园边界每一段向外拉成四边形条带，围成一圈填满。
 *
 * 不用「世界环挖洞」是因为 MapLibre 渲染超大带洞多边形时洞会失效，
 * 校外的中国地质大学、喻家湖照样露出来。条带都是简单四边形，不依赖洞的语义。
 */
function buildMaskBands(ring: [number, number][]) {
  const FAR = 12; // 向外拉多少度，远超视野范围
  const features = [];
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    // 从边界线段向外（远离校园中心）延伸
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const out = (p: [number, number]): [number, number] => {
      const dx = p[0] - mid[0];
      const dy = p[1] - mid[1];
      const len = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / len) * FAR, p[1] + (dy / len) * FAR];
    };
    features.push({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [[a, b, out(b), out(a), a]],
      },
    });
  }
  return features;
}

export default function MapView() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{ start?: maplibregl.Marker; end?: maplibregl.Marker }>({});

  const [boundary, setBoundary] = useState<Boundary | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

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

  // ---- 地图初始化 ----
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
          center: [(bd.view[0] + bd.view[2]) / 2, (bd.view[1] + bd.view[3]) / 2],
          zoom: 15.4,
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

      m.on("load", async () => {
        for (const l of m.getStyle().layers) {
          if (l.type === "fill" && l.id.includes("building")) {
            m.setLayoutProperty(l.id, "visibility", "none");
          }
        }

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
            } catch (err) {
              console.warn(`图层 ${spec.id} 加载失败`, err);
            }
          }),
        );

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

        // 校外遮罩。
        //
        // 试过「世界环挖洞」：洞的环绕方向按 GeoJSON 规范设对了（外环逆时针、
        // 洞顺时针），但 MapLibre 渲染超大带洞多边形时会把洞当独立多边形，
        // 在地大位置渲染出 6 个要素——遮罩失效，校外的地大、喻家湖照样露出来。
        //
        // 换成把遮罩拆成一圈条带：绕着校园边界向外扩，填满四周但校园内是空的。
        // 每条带都是简单四边形，不依赖洞的语义。
        m.addSource("mask", {
          type: "geojson",
          data: { type: "FeatureCollection", features: buildMaskBands(bd.ring) },
        });
        m.addLayer({
          id: "mask-fill",
          type: "fill",
          source: "mask",
          paint: { "fill-color": "#F7F8FA", "fill-opacity": 1 },
        });
        // 关键：遮罩必须在校内图层之下。遮罩本来只该盖校外，
        // 但它排在路网和建筑之后，会把校内内容一起盖掉。
        for (const id of ["buildings-ground", "buildings-fill", "buildings-outline",
                          "buildings-label", "ways-ride", "ways-foot",
                          "annotations-circle", "annotations-label"]) {
          if (m.getLayer(id)) m.moveLayer(id);
        }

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

  // ---- 算路 ----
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

  // ---- 点地图：标注模式打点，否则设终点（起点默认定位）----
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const onClick = (ev: maplibregl.MapMouseEvent) => {
      const { lng, lat } = ev.lngLat;
      if (!boundary || !pointInPolygon([lng, lat], boundary.ring)) return;
      if (annotating) {
        setDraft({ lng, lat });
        return;
      }
      const pt: Pt = { lng, lat, label: "地图上选的点" };
      // 终点是核心：点地图默认设终点，起点已有位置
      setEnd(pt);
    };
    m.on("click", onClick);
    return () => {
      m.off("click", onClick);
    };
  }, [boundary, annotating]);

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
    markers.current.start = start ? mk(start, "#2F6FED") : undefined;
    markers.current.end = end ? mk(end, "#D92D20") : undefined;
  }, [start, end]);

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
    if (route && route.coords.length > 1) {
      const b = new maplibregl.LngLatBounds(route.coords[0], route.coords[0]);
      for (const c of route.coords) b.extend(c);
      m.fitBounds(b, {
        padding: { top: 120, bottom: 300, left: 48, right: 48 },
        duration: 600,
      });
    }
  }, [route]);

  // ---- 搜索 ----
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

  // ---- 图层可见性 ----
  useEffect(() => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    for (const spec of allLayers()) {
      for (const layer of spec.layers) {
        if (!m.getLayer(layer.id)) continue;
        m.setLayoutProperty(
          layer.id,
          "visibility",
          visible[spec.id] === false ? "none" : "visible",
        );
      }
    }
  }, [visible]);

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
  }, [annotations]);

  useEffect(() => {
    fetch("/api/annotations")
      .then((r) => r.json())
      .then((d) => setAnnotations(d.items ?? []))
      .catch(() => {});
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
      {/* MapLibre 的 .maplibregl-map 是无层 CSS，优先级高于 Tailwind 的
          @layer utilities，会盖掉 absolute。定位交给外层。 */}
      <div className="absolute inset-0">
        <div ref={container} className="h-full w-full" />
      </div>

      {/* 顶部：起终点两个入口 */}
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
                {results.map((p) => (
                  <li key={p.id}>
                    <button
                      onMouseDown={() => pick(p)}
                      className="flex w-full items-baseline gap-sm border-b border-text/5 px-md py-sm text-left last:border-b-0 active:bg-text/5"
                    >
                      <span className="truncate text-sm text-text">{p.name}</span>
                      <span className="shrink-0 text-xs text-text/40">{p.kind}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query && results.length === 0 && (
              <p className="border-t border-text/10 px-md py-sm text-sm text-text/40">
                搜不到「{query}」
              </p>
            )}
          </div>
        )}
      </div>

      {/* 右侧工具 */}
      <div className="absolute bottom-52 right-md z-20 flex flex-col gap-sm">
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
      </div>

      {showLayers && (
        <div className="absolute bottom-52 right-16 z-30 w-40 rounded-lg bg-surface p-sm shadow-lg ring-1 ring-text/10">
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
                className="h-4 w-4 accent-primary"
              />
              <span className="text-sm text-text">{spec.label}</span>
            </label>
          ))}
        </div>
      )}

      {annotating && !draft && (
        <div className="absolute inset-x-md top-32 z-20 rounded-lg bg-danger px-md py-sm text-sm text-primary-fg shadow-sm">
          点地图标位置
        </div>
      )}

      {draft && (
        <div className="absolute inset-x-md top-32 z-30 rounded-lg bg-surface p-md shadow-lg ring-1 ring-text/10">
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

      {/* 底部结果面板 */}
      <div className="absolute inset-x-0 bottom-14 z-20 bg-surface px-md pb-md pt-md shadow-lg">
        <div className="flex gap-sm">
          <button
            onClick={() => setMode("walk")}
            className={`flex-1 rounded-md py-xs text-sm ${
              mode === "walk" ? "bg-text text-primary-fg" : "text-text/60"
            }`}
          >
            步行
          </button>
          <button
            onClick={() => setMode("ride")}
            className={`flex-1 rounded-md py-xs text-sm ${
              mode === "ride" ? "bg-text text-primary-fg" : "text-text/60"
            }`}
          >
            骑车
          </button>
        </div>

        {routing && <p className="mt-md text-sm text-text/50">正在算路…</p>}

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

        {!start && !end && !error && (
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
    </div>
  );
}
