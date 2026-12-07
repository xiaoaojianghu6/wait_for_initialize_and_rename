"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { gcj02ToWgs84 } from "@/map/locate/geo";

type Place = { id: number; name: string; kind: string; lng: number; lat: number };
type Pt = { lng: number; lat: number; label: string };
type Route = {
  coords: [number, number][];
  meters: number;
  minutes: number;
  snapFrom: number;
  snapTo: number;
};

const CENTER: [number, number] = [114.42, 30.515];
const STYLE = "https://tiles.openfreemap.org/styles/liberty";
/** 吸附距离超过这个值就明说，别让用户以为路线真是从选点算起的 */
const SNAP_WARN = 80;

export default function MapView() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<{ start?: maplibregl.Marker; end?: maplibregl.Marker }>({});

  const [start, setStart] = useState<Pt | null>(null);
  const [end, setEnd] = useState<Pt | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [locating, setLocating] = useState(false);

  // 起点终点变了就重算
  useEffect(() => {
    if (!start || !end) {
      setRoute(null);
      setError(null);
      return;
    }
    let cancelled = false;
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
          return;
        }
        setError(null);
        setRoute(data);
      } catch {
        if (!cancelled) setError("请求失败");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  // 初始化地图
  useEffect(() => {
    if (!container.current || map.current) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE,
      center: CENTER,
      zoom: 15,
      attributionControl: false,
    });
    m.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
    m.on("load", () => {
      m.addSource("route", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } },
      });
      m.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#2F6FED", "line-width": 5, "line-opacity": 0.9 },
      });
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  // 点地图：依次设起点、终点
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const pt: Pt = { lng: e.lngLat.lng, lat: e.lngLat.lat, label: "地图上选的点" };
      if (!start) setStart(pt);
      else if (!end) setEnd(pt);
      else {
        // 两点都选完了，再点就是重新开始
        setStart(pt);
        setEnd(null);
      }
    };
    m.on("click", onClick);
    return () => {
      m.off("click", onClick);
    };
  }, [start, end]);

  // 画起终点标记
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const mk = (pt: Pt, color: string) => {
      const el = document.createElement("div");
      el.style.cssText =
        `width:16px;height:16px;border-radius:50%;background:${color};` +
        `border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)`;
      return new maplibregl.Marker({ element: el }).setLngLat([pt.lng, pt.lat]).addTo(m);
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
      m.fitBounds(b, { padding: { top: 90, bottom: 220, left: 40, right: 40 }, duration: 600 });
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
      const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data.items ?? []);
    }, 200);
    return () => clearTimeout(t);
  }, [query]);

  const pick = (p: Place) => {
    const pt: Pt = { lng: p.lng, lat: p.lat, label: p.name };
    if (!start) setStart(pt);
    else setEnd(pt);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 500 });
    setQuery("");
    setResults([]);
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

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <div ref={container} className="absolute inset-0" />

      {/* 搜索 */}
      <div className="absolute inset-x-md top-md z-10">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜地点：东九、韵苑、食堂…"
          className="w-full rounded-md border border-text/10 bg-surface px-md py-sm text-text shadow-sm outline-none placeholder:text-text/40 focus:border-primary"
        />
        {results.length > 0 && (
          <ul className="mt-xs max-h-60 overflow-auto rounded-md border border-text/10 bg-surface shadow-lg">
            {results.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => pick(p)}
                  className="flex w-full items-baseline gap-sm px-md py-sm text-left hover:bg-text/5"
                >
                  <span className="truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-text/40">{p.kind}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 定位按钮 */}
      <button
        onClick={locate}
        disabled={locating}
        aria-label="定位"
        className="absolute right-md top-20 z-10 flex h-11 w-11 items-center justify-center rounded-md bg-surface shadow-md disabled:opacity-50"
      >
        <span className="h-3 w-3 rounded-full bg-primary" />
      </button>

      {/* 底部面板 */}
      <div className="absolute inset-x-0 bottom-0 z-10 rounded-t-lg bg-surface p-md shadow-lg">
        <div className="flex items-center gap-sm text-sm">
          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
          <span className="truncate text-text/70">{start?.label ?? "点地图或搜地点设起点"}</span>
        </div>
        <div className="mt-xs flex items-center gap-sm text-sm">
          <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
          <span className="truncate text-text/70">{end?.label ?? "再点一下设终点"}</span>
        </div>

        {route && (
          <>
            <div className="mt-md flex items-baseline gap-sm border-t border-text/10 pt-md">
              <span className="text-2xl font-semibold text-primary">{route.minutes}</span>
              <span className="text-sm text-text/70">分钟</span>
              <span className="ml-auto text-sm text-text/50">{route.meters} 米</span>
            </div>
            {Math.max(route.snapFrom, route.snapTo) > SNAP_WARN && (
              <p className="mt-xs text-xs text-text/60">
                选点离最近的路有 {Math.max(route.snapFrom, route.snapTo)} 米，
                路线从那条路算起，实际会多走一段。
              </p>
            )}
          </>
        )}

        {error && <p className="mt-md text-sm text-danger">{error}</p>}

        {(start || end) && (
          <button
            onClick={reset}
            className="mt-md w-full rounded-md border border-text/15 py-sm text-sm text-text/70"
          >
            重新选点
          </button>
        )}
      </div>
    </div>
  );
}
