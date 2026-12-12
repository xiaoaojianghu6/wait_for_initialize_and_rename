"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/game/client/icons";
import type { Cam, MapMeta, Place } from "../types";
import { useCamera } from "./useCamera";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type GameMapProps = {
  meta: MapMeta;
  places: Place[];
  selectedId?: string | null;
  onSelect?: (place: Place) => void;
  /** 路线（世界像素坐标序列） */
  route?: [number, number][] | null;
  /** 今日委托的目标地点 id */
  questIds?: string[];
  /** 地点占领者：地点 id → 占领者玩家 id */
  owners?: Record<string, string>;
  meId?: string;
  /** 有新故事的地点 */
  freshIds?: string[];
  /** 程序化飞到某地：seq 变化时触发 */
  focus?: { id: string; seq: number } | null;
  /** 每个地点点赞最高的一条故事（地图气泡，她的 story-anchor 形态） */
  storyNotes?: Record<string, { id: string; title: string; author: string; likes: number; liked: boolean }>;
  /** 点赞气泡里的故事 */
  onLikeStory?: (storyId: string) => void;
  /** 开发者模式：点击未命名建筑弹出命名弹窗 */
  devMode?: boolean;
  onDevCreate?: (bid: string, cat: string) => void;
  /** 设备定位在地图上的位置（世界像素），画成她的 location-dot */
  geoPoint?: { x: number; y: number } | null;
  /** 点「定位」按钮 */
  onLocate?: () => void;
  geoBusy?: boolean;
  /** 程序化飞到一个世界坐标点：seq 变化时触发（定位后把镜头带过去） */
  focusPoint?: { x: number; y: number; seq: number } | null;
  /** 叠在地图上的额外内容（导航中走在路线上的松鼠） */
  walker?: ReactNode;
};

// 她的 storyTokens：每个地点一个小物件便签（16×16 像素图标），逐字照抄
const STORY_TOKENS: Record<string, [string, string, string, string]> = {
  library: ['书签', 'M2 3h11v1h2v9H4v-1H2z', 'M3 4h9v6H3z M4 11h9v1H4z', 'M9 4h2v6l-1-1-1 1z'],
  museum: ['老相机', 'M2 5h3V3h5v2h4v1h1v7H1V6h1z', 'M2 7h12v4H2z M6 4h3v1H6z', 'M7 7h3v1h1v2h-1v1H7v-1H6V8h1z M12 6h1v1h-1z'],
  'youth-park': ['树叶', 'M2 12V8h2V6h2V4h4V3h4v5h-1v2h-2v2H8v1H4v2H2v-2H1v-1z', 'M4 10V8h2V6h3V5h3v2h-2v2H7v2H4z', 'M6 9h2V8h2V7h1v2H9v1H7v1H6z'],
  field: ['跑鞋', 'M1 11h2V9h2V5h3v2h2V6h2v3h1v1h2v4H1z', 'M3 11h3V8h2v1h3v1h2v2H3z', 'M2 12h12v1H2z M7 8h1v1H7z M9 9h1v1H9z'],
  west12: ['咖啡杯', 'M3 5h8v1h3v1h1v3h-1v1h-3v1h-1v1H5v-1H4v-1H3z M2 14h11v1H2z', 'M4 6h6v4H9v1H5v-1H4z M11 7h2v2h-2z', 'M5 1h1v2H5z M8 2h1v2H8z M5 7h1v2H5z'],
  'yujia-lake': ['纸船', 'M1 9h2V7h2V5h2V3h1v3h2V5h1v3h2v1h2v2h-2v2H4v-1H3v-1H1z', 'M3 9h3V7h1V5h1v4h4v1H9v1H5v-1H3z', 'M5 8h1V7h1v2H5z M9 7h1v2H9z'],
};

export default function GameMap({
  meta,
  places,
  selectedId,
  onSelect,
  route,
  questIds = [],
  owners = {},
  meId = "",
  freshIds = [],
  focus,
  storyNotes = {},
  onLikeStory,
  devMode,
  onDevCreate,
  geoPoint,
  onLocate,
  geoBusy = false,
  focusPoint,
  walker,
}: GameMapProps) {
  const world = useMemo(() => ({ w: meta.width, h: meta.height }), [meta.width, meta.height]);
  const { viewportRef, size, cam, fit, ready, dragging, movedRef, zoomBy, flyTo, fitAll, centerWorld, handlers } =
    useCamera(world);

  const [terrainOk, setTerrainOk] = useState(false);
  const [vegOk, setVegOk] = useState(0);
  const [svgText, setSvgText] = useState<string | null>(null);
  const [bdOk, setBdOk] = useState(false);
  const [bdImgOk, setBdImgOk] = useState(0);
  // b2/b3（食堂运动、其余）只在第一次放大到对应层级时才开始下载：
  // 手机首屏少拉 ~1MB，批次弹出时图已在缓存里，不卡顿
  const [lazyB, setLazyB] = useState<number[]>([]);
  const bdRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef(cam);
  camRef.current = cam;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const fitRef = useRef(fit);
  fitRef.current = fit;

  useEffect(() => {
    let alive = true;
    fetch("/game/assets/map/buildings.svg")
      .then((r) => r.text())
      .then((t) => alive && setSvgText(t))
      .catch(() => alive && setSvgText(""));
    return () => {
      alive = false;
    };
  }, []);

  /** 让一批楼栋从 (ox, oy) 向外依次长出来 */
  // 开场：把楼栋 SVG 一次性注入，再让学院/教学楼先长、宿舍跟上，从南大门向外铺开。
  // 这里不能用 dangerouslySetInnerHTML：React 19 在每次更新时都会重写 innerHTML，
  // 会把我们手动加的 .in 动画类冲掉。所以这个 div 的子节点完全由我们管。
  useEffect(() => {
    const layer = bdRef.current;
    if (!svgText || !ready || !layer) return;
    layer.textContent = "";
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const root = doc.documentElement;
    if (root.nodeName.toLowerCase() !== "svg") return;
    layer.appendChild(document.importNode(root, true));
    setBdOk(true);
    return () => {
      layer.textContent = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svgText, ready]);

  // 放大才长楼栋：楼栋已按批次栅格化成 PNG，这里只切换 4 张批次图的出现/收回
  const batchRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = batchRef.current;
    if (!box || !ready) return;
    const rel = cam.s / fit;
    const maxB = rel >= 1.85 ? 3 : rel >= 1.55 ? 2 : rel >= 1.3 ? 1 : rel >= 1.12 ? 0 : -1;
    for (const img of Array.from(box.querySelectorAll<HTMLImageElement>("img.bd-img"))) {
      const b = Number(img.dataset.b ?? 0);
      img.classList.toggle("in", b <= maxB);
    }
    setLazyB((prev) => {
      const need = [2, 3].filter((b) => b <= maxB && !prev.includes(b));
      return need.length ? [...prev, ...need] : prev;
    });
  }, [cam, fit, ready, bdOk]);

  // 文字标签：按缩放等级出现，直接显示名字（不靠悬停）；重点地名全程可见
  const zoomLevel = cam.s / fit >= 1.85 ? 3 : cam.s / fit >= 1.45 ? 2 : cam.s / fit >= 1.12 ? 1 : 0;
  const maxB = cam.s / fit >= 1.85 ? 3 : cam.s / fit >= 1.55 ? 2 : cam.s / fit >= 1.3 ? 1 : cam.s / fit >= 1.12 ? 0 : -1;
  useEffect(() => {
    const layer = bdRef.current;
    if (!layer) return;
    // 标签密度借用她 map-labels.css 的 compact-overview 思路：
    // 低倍只留少量关键地名，中倍起逐级放开，宿舍群组名永远不给单个楼
    const FEAT = new Set(["library", "yujia-lake", "south-gate", "field", "yujia-hill"]);
    const rel = zoomLevel;
    for (const t of Array.from(layer.querySelectorAll<SVGTextElement>("text.lbl"))) {
      const lvl = Number(t.dataset.lvl ?? 3);
      const feat = FEAT.has(t.getAttribute("data-pid") ?? "");
      t.classList.toggle("on", feat || rel >= lvl);
    }
    for (const m of Array.from(layer.querySelectorAll<SVGGElement>(".bd-mark"))) {
      m.classList.toggle("on", zoomLevel >= 1);
    }
  }, [zoomLevel, bdOk]);

  // 选中地点时高亮它的命中轮廓（队友的 landmark-footprints 交互）
  useEffect(() => {
    const layer = bdRef.current;
    if (!layer) return;
    for (const el of Array.from(layer.querySelectorAll<SVGElement>("[data-footprint]"))) {
      el.classList.toggle("is-focused", el.getAttribute("data-footprint") === selectedId);
    }
  }, [selectedId, bdOk]);

  // 缩小的时候把花草/草丛这些细碎件藏起来，少画几千个节点；data-dev 控制「未命名楼可点」只在开发者模式生效
  useEffect(() => {
    const svg = bdRef.current?.querySelector("svg");
    if (svg) {
      svg.setAttribute("data-zoom", String(zoomLevel));
      svg.setAttribute("data-dev", devMode ? "1" : "0");
    }
  }, [zoomLevel, bdOk, devMode]);

  // 程序化飞行
  useEffect(() => {
    if (!focus || !ready) return;
    const p = places.find((x) => x.id === focus.id);
    if (!p) return;
    flyTo({ wx: p.x, wy: p.y - 26, s: clamp(fit * 2.4, 1.5, 3.2), ms: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.seq, ready]);

  // 定位成功后飞到设备所在位置
  useEffect(() => {
    if (!focusPoint || !ready) return;
    flyTo({ wx: focusPoint.x, wy: focusPoint.y, s: clamp(fit * 2.6, 1.8, 3.4), ms: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPoint?.seq, ready]);

  const questSet = useMemo(() => new Set(questIds), [questIds]);
  const freshSet = useMemo(() => new Set(freshIds), [freshIds]);

  // 只留小小的提示点（今日委托 / 新故事 / 当前选中），名字交给 SVG 标签
  const dots = useMemo(() => {
    const out: { p: Place; kind: string }[] = [];
    for (const p of places) {
      const isSel = p.id === selectedId;
      const isQuest = questSet.has(p.id);
      const isFresh = freshSet.has(p.id);
      // 概览不再铺占位圆点：地标有矢量标记，楼名有标签，整栋楼身可点
      if (!isSel && !isQuest && !isFresh) continue;
      const sx = p.x * cam.s + cam.x;
      const sy = p.y * cam.s + cam.y;
      if (sx < -30 || sy < -30 || sx > size.w + 30 || sy > size.h + 30) continue;
      out.push({ p, kind: isSel ? "sel" : isQuest ? "quest" : isFresh ? "fresh" : "base" });
    }
    return out;
  }, [places, cam, size.w, size.h, questSet, freshSet, selectedId]);

  const loading = !terrainOk || vegOk < 2 || !bdOk || bdImgOk < 2 || !ready;

  const pick = (p: Place) => {
    if (movedRef.current) return;
    onSelect?.(p);
  };

  // 点击 SVG 里的楼栋名、地标命中区
  const onLayerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (movedRef.current) return;
    const pidHit = target.closest?.("[data-pid]")?.getAttribute("data-pid");
    const fpHit = target.closest?.("[data-footprint]")?.getAttribute("data-footprint");
    const pid = pidHit ?? fpHit;
    if (pid) {
      const p = places.find((x) => x.id === pid);
      if (p) onSelect?.(p);
      return;
    }
    // 开发者模式：点未命名建筑可以直接命名
    if (devMode && onDevCreate) {
      const bid = target.closest?.("[data-bid]")?.getAttribute("data-bid");
      if (bid) onDevCreate(bid, "other");
    }
  };

  return (
    <div
      className={`map-viewport${dragging ? " dragging" : ""}`}
      ref={viewportRef}
      tabIndex={0}
      role="application"
      aria-label="华科校园像素地图，可拖动、滚轮或双指缩放，点图钉查看地点"
      {...handlers}
    >
      <div
        className="map-world"
        data-zoom={zoomLevel}
        style={{
          width: world.w,
          height: world.h,
          transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.s})`,
          "--inverse-scale": String(1 / cam.s),
        } as React.CSSProperties}
      >
        <img
          className="campus-map"
          src="/game/assets/map/terrain.png"
          width={world.w}
          height={world.h}
          alt="华科主校区像素地图：真实路网、湖、林地与操场，校外为未开发区域。"
          draggable={false}
          onLoad={() => setTerrainOk(true)}
          style={{ width: world.w, height: world.h }}
        />
        <img
          className="veg-layer veg-back"
          src="/game/assets/map/veg-back.png"
          width={world.w}
          height={world.h}
          alt=""
          aria-hidden="true"
          draggable={false}
          onLoad={() => setVegOk((n) => n + 1)}
          style={{ width: world.w, height: world.h }}
        />
        <div className="bd-batches" ref={batchRef} aria-hidden="true">
          {[0, 1, ...lazyB].sort((a, b) => a - b).map((b) => (
            <img
              key={b}
              className="bd-img"
              data-b={b}
              src={`/game/assets/map/bd-b${b}.png`}
              width={world.w}
              height={world.h}
              alt=""
              draggable={false}
              onLoad={() => setBdImgOk((n) => n + 1)}
              style={{ width: world.w, height: world.h }}
            />
          ))}
        </div>
        <div className="bd-layer" ref={bdRef} onClick={onLayerClick} />
        <img
          className="veg-layer veg-front"
          src="/game/assets/map/veg-front.png"
          width={world.w}
          height={world.h}
          alt=""
          aria-hidden="true"
          draggable={false}
          onLoad={() => setVegOk((n) => n + 1)}
          style={{ width: world.w, height: world.h }}
        />

        {route && route.length > 1 ? (
          <svg className="route-layer" viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
            <polyline
              className="route-line-shadow"
              points={route.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              className="route-line"
              points={route.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ) : null}

        <div className="map-pins">
          {dots.map(({ p, kind }) => (
            <button
              key={`${p.id}-${kind}`}
              type="button"
              className={`map-dot ${kind}`}
              style={{ left: p.x, top: p.y }}
              aria-label={`查看${p.name}`}
              onClick={() => pick(p)}
            />
          ))}
          {zoomLevel >= 1 &&
            size.w > 720 &&
            (() => {
              // 她的低倍节奏：气泡只在放大后出现，且一次只挑离屏幕中心最近的几张，避免满屏叠卡。
              // 手机上一律不出：屏幕小、气泡占半屏，用户明确要求去掉（2026-12-12）
              const cx = size.w / 2;
              const cy = size.h / 2;
              const ranked = places
                .filter((p) => storyNotes[p.id])
                .map((p) => {
                  const sx = p.x * cam.s + cam.x;
                  const sy = p.y * cam.s + cam.y;
                  return { p, sx, sy, inView: sx > -60 && sy > -80 && sx < size.w + 60 && sy < size.h + 80 };
                })
                .filter((r) => r.inView)
                .sort((a, b) => (a.sx - cx) ** 2 + (a.sy - cy) ** 2 - ((b.sx - cx) ** 2 + (b.sy - cy) ** 2));
              const selFirst = ranked.find((r) => r.p.id === selectedId);
              const picked = (selFirst ? [selFirst, ...ranked.filter((r) => r.p.id !== selectedId)] : ranked).slice(0, 7);
              // 世界坐标里做一次竖直避让：气泡宽 228px（世界像素），同一横带内上下错开
              const lane: typeof picked = [];
              for (const item of picked) {
                let { sy } = item;
                while (lane.some((o) => Math.abs(o.p.x - item.p.x) < 170 && Math.abs(o.sy - sy) < 64)) sy += 64;
                lane.push({ ...item, sy });
              }
              const chosen = lane;
              return chosen.map(({ p, sy }) => {
                const note = storyNotes[p.id];
                const token = STORY_TOKENS[p.id];
                return (
                  <div key={`note-${p.id}`} className="story-anchor" style={{ left: p.x, top: sy }}>
                    <div className="story-bubble">
                      <button
                        type="button"
                        className="bubble-main"
                        onClick={() => pick(p)}
                        aria-label={`查看${p.name}的故事：${note.title}`}
                      >
                        {token ? (
                          <svg className="note-token" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
                            <path className="token-ink" d={token[1]} />
                            <path className="token-fill" d={token[2]} />
                            <path className="token-detail" d={token[3]} />
                          </svg>
                        ) : null}
                        <span className="bubble-title">{note.title}</span>
                      </button>
                      <button
                        type="button"
                        className={`bubble-like${note.liked ? " liked" : ""}`}
                        aria-label={`${note.liked ? "取消点赞" : "点赞"}：${note.title}，${note.likes} 赞`}
                        aria-pressed={note.liked}
                        onClick={() => onLikeStory?.(note.id)}
                      >
                        <Icon name="heart" size={19} />
                        <span>{note.likes}</span>
                      </button>
                      {token ? (
                        <span className="note-caption" aria-hidden="true">
                          {token[0]} · {note.title}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              });
            })()}
        </div>

        {geoPoint ? (
          <div className="location-anchor" style={{ left: geoPoint.x, top: geoPoint.y }}>
            <span className="location-dot" />
          </div>
        ) : null}
        {walker}
      </div>

      {loading ? (
        <div className="map-loading">
          <img className="loading-mascot" src="/game/assets/mascot.png" alt="" />
          正在打开你的像素校园…
        </div>
      ) : null}

      <div className="map-tools" aria-label="地图工具">
        <button type="button" className="map-tool pixel-panel" aria-label="放大地图" title="放大地图" onClick={() => zoomBy(1.35)}>
          <Icon name="plus" size={16} />
        </button>
        <button type="button" className="map-tool pixel-panel" aria-label="缩小地图" title="缩小地图" onClick={() => zoomBy(1 / 1.35)}>
          <Icon name="minus" size={16} />
        </button>
        <button type="button" className="map-tool pixel-panel" aria-label="查看全校" title="查看全校" onClick={fitAll}>
          <Icon name="fit" size={16} />
        </button>
        {onLocate ? (
          <button
            type="button"
            className={`map-tool pixel-panel map-locate${geoBusy ? " is-busy" : ""}`}
            aria-label="定位到我的位置"
            title="定位到我的位置"
            aria-busy={geoBusy}
            onClick={onLocate}
          >
            <Icon name="target" size={16} />
          </button>
        ) : null}
      </div>
      <div className="zoom-caption">拖动探索 · 放大看楼栋长出来</div>
    </div>
  );
}

export type { Cam };
