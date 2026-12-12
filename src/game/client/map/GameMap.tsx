"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/game/client/icons";
import type { Cam, MapMeta, Place } from "../types";
import { useCamera } from "./useCamera";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type RevealItem = { el: SVGElement; b: number; cx: number; cy: number; on: boolean };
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
}: GameMapProps) {
  const world = useMemo(() => ({ w: meta.width, h: meta.height }), [meta.width, meta.height]);
  const { viewportRef, size, cam, fit, ready, dragging, movedRef, zoomBy, flyTo, fitAll, centerWorld, handlers } =
    useCamera(world);

  const [terrainOk, setTerrainOk] = useState(false);
  const [vegOk, setVegOk] = useState(0);
  const [svgText, setSvgText] = useState<string | null>(null);
  const [bdOk, setBdOk] = useState(false);
  const bdRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<RevealItem[]>([]);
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
  const reveal = (batch: number, ox: number, oy: number, base: number, span: number, onlyVisible: boolean) => {
    const c = camRef.current;
    const { w, h } = sizeRef.current;
    const list = itemsRef.current.filter((it) => {
      if (it.b !== batch || it.on) return false;
      if (!onlyVisible) return true;
      const sx = it.cx * c.s + c.x;
      const sy = it.cy * c.s + c.y;
      return sx > -90 && sy > -90 && sx < w + 90 && sy < h + 90;
    });
    if (!list.length) return;
    let maxD = 1;
    for (const it of list) maxD = Math.max(maxD, Math.hypot(it.cx - ox, it.cy - oy));
    for (const it of list) {
      it.on = true;
      const d = Math.hypot(it.cx - ox, it.cy - oy) / maxD;
      it.el.style.setProperty("--d", `${Math.round(base + d * span)}ms`);
      it.el.classList.add("in");
    }
  };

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
    const els = Array.from(layer.querySelectorAll<SVGElement>(".bd, .bds"));
    const items = els.map((el) => ({
      el,
      b: Number(el.dataset.b ?? 3),
      cx: Number(el.dataset.cx ?? 0),
      cy: Number(el.dataset.cy ?? 0),
      on: false,
    }));
    itemsRef.current = items;
    setBdOk(true);
    return () => {
      layer.textContent = "";
      itemsRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svgText, ready]);

  // 放大才长楼栋：先是树，拉近后学院/教学楼先冒出来，再宿舍，再食堂/运动，最后其余
  useEffect(() => {
    if (!ready || !itemsRef.current.length) return;
    const rel = cam.s / fit;
    const maxB = rel >= 1.85 ? 3 : rel >= 1.55 ? 2 : rel >= 1.3 ? 1 : rel >= 1.12 ? 0 : -1;
    // 缩回去要能收：高批次楼栋淡出，回到「只有树和地面」的状态
    for (const it of itemsRef.current) {
      if (it.b > maxB && it.on) {
        it.on = false;
        it.el.classList.remove("in");
      }
    }
    if (rel < 1.12) return;
    const { wx, wy } = centerWorld();
    if (rel >= 1.85) {
      reveal(0, wx, wy, 0, 800, true);
      reveal(1, wx, wy, 80, 800, true);
      reveal(2, wx, wy, 160, 800, true);
      reveal(3, wx, wy, 240, 900, true);
    } else if (rel >= 1.55) {
      reveal(0, wx, wy, 0, 800, true);
      reveal(1, wx, wy, 100, 800, true);
      reveal(2, wx, wy, 200, 800, true);
    } else if (rel >= 1.3) {
      reveal(0, wx, wy, 0, 800, true);
      reveal(1, wx, wy, 120, 800, true);
    } else {
      reveal(0, wx, wy, 0, 900, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, fit, ready]);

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

  // 缩小的时候把花草/草丛这些细碎件藏起来，少画几千个节点
  useEffect(() => {
    const svg = bdRef.current?.querySelector("svg");
    if (svg) svg.setAttribute("data-zoom", String(zoomLevel));
  }, [zoomLevel, bdOk]);

  // 程序化飞行
  useEffect(() => {
    if (!focus || !ready) return;
    const p = places.find((x) => x.id === focus.id);
    if (!p) return;
    flyTo({ wx: p.x, wy: p.y - 26, s: clamp(fit * 2.4, 1.5, 3.2), ms: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.seq, ready]);

  const questSet = useMemo(() => new Set(questIds), [questIds]);
  const freshSet = useMemo(() => new Set(freshIds), [freshIds]);

  // 只留小小的提示点（今日委托 / 新故事 / 当前选中），名字交给 SVG 标签
  const dots = useMemo(() => {
    const out: { p: Place; kind: string }[] = [];
    for (const p of places) {
      const isSel = p.id === selectedId;
      const isQuest = questSet.has(p.id);
      const isFresh = freshSet.has(p.id);
      // 全校视角下只给地标和一等地名留一个小点，避免满屏图钉；放大后楼名自己会出来
      const isBase = (p.kind === "landmark" || p.tier === 1) && cam.s / fit < 1.12;
      if (!isSel && !isQuest && !isFresh && !isBase) continue;
      const sx = p.x * cam.s + cam.x;
      const sy = p.y * cam.s + cam.y;
      if (sx < -30 || sy < -30 || sx > size.w + 30 || sy > size.h + 30) continue;
      out.push({ p, kind: isSel ? "sel" : isQuest ? "quest" : isFresh ? "fresh" : "base" });
    }
    return out;
  }, [places, cam, size.w, size.h, questSet, freshSet, selectedId, fit]);

  const loading = !terrainOk || vegOk < 2 || !bdOk || !ready;

  const pick = (p: Place) => {
    if (movedRef.current) return;
    onSelect?.(p);
  };

  // 点击 SVG 里的楼栋名、地标命中区
  const onLayerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    const pidHit = target.closest?.("[data-pid]")?.getAttribute("data-pid");
    const fpHit = target.closest?.("[data-footprint]")?.getAttribute("data-footprint");
    const pid = pidHit ?? fpHit;
    if (!pid || movedRef.current) return;
    const p = places.find((x) => x.id === pid);
    if (p) onSelect?.(p);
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
            (() => {
              // 她的低倍节奏：气泡只在放大后出现，且一次只挑离屏幕中心最近的几张，避免满屏叠卡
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
      </div>

      {loading ? (
        <div className="map-loading">
          <span className="loading-sun">✦</span>正在打开你的像素校园…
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
      </div>
      <div className="zoom-caption">拖动探索 · 滚轮或双指缩放 · 放大看楼栋长出来</div>
    </div>
  );
}

export type { Cam };
