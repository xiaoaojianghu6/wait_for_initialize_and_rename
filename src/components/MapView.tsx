"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { gcj02ToWgs84, pointInPolygon } from "@/map/locate/geo";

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

      m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    m.on("load", async () => {
      // 通用底图的建筑是综合过的灰块、楼名不渲染。藏掉它，用自己的轮廓。
      for (const l of m.getStyle().layers) {
        if (l.type === "fill" && l.id.includes("building")) {
          m.setLayoutProperty(l.id, "visibility", "none");
        }
      }

      try {
        const buildings = await fetch("/api/buildings").then((r) => r.json());
        m.addSource("buildings", { type: "geojson", data: buildings });
        m.addLayer({
          id: "buildings-fill",
          type: "fill",
          source: "buildings",
          paint: {
            "fill-color": "#FFFFFF",
            "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.9, 16, 1],
          },
        });
        m.addLayer({
          id: "buildings-outline",
          type: "line",
          source: "buildings",
          paint: {
            "line-color": "#1A1A1A",
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.3, 16, 0.55],
            "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 17, 1.4],
          },
        });
        m.addLayer({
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
        });
      } catch {
        // 建筑图层拉不到就退回底图自带的，不影响导航
      }

      // 自己的步行路网图层。通用底图不突出校园内部道路。
      try {
        const ways = await fetch("/api/ways").then((r) => r.json());
        m.addSource("ways", { type: "geojson", data: ways });
        m.addLayer({
          id: "ways-line",
          type: "line",
          source: "ways",
          paint: {
            // 蓝色留给导航路线。路网是背景信息，用中性灰。
            "line-color": "#1A1A1A",
            "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.8, 17, 1.6, 19, 3],
            "line-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0.14, 17, 0.28],
          },
        });
      } catch {
        // 路网图层只是锦上添花，拉不到不影响导航
      }

      // 校外遮罩：整个世界减去校园，填成底色。
      // 边界是真实多边形，边缘建筑完整保留，不会被矩形切掉。
      m.addSource("mask", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "Polygon",
            coordinates: [
              [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]],
              bd.ring,
            ],
          },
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
      m.addLayer({
        id: "route-casing",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#FFFFFF", "line-width": 9, "line-opacity": 0.9 },
      });
      m.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#2F6FED", "line-width": 5 },
      });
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
  }, [start, end, boundary]);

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

  if (mapError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-surface p-lg">
        <p className="max-w-xs text-center text-text/70">{mapError}</p>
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

      {/* 定位 */}
      <button
        onClick={locate}
        disabled={locating}
        aria-label="用我的位置当起点"
        className="absolute right-md top-20 z-20 flex h-11 w-11 items-center justify-center rounded-lg bg-surface shadow-lg ring-1 ring-text/10 active:bg-text/5 disabled:opacity-50"
      >
        <svg className="h-5 w-5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="7.5" />
          <path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" strokeLinecap="round" />
        </svg>
      </button>

      {/* 底部面板：深墨色浮层，和浅色地图拉开层次 */}
      <div className="absolute inset-x-0 bottom-0 z-20 rounded-t-lg bg-text px-md pb-lg pt-md text-primary-fg shadow-2xl">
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
