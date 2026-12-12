"use client";

/**
 * 导航途中走在路线上的松鼠。
 *
 * 两种走法：
 * - 实时（有新鲜定位）：松鼠站在「真实位置在路线上的投影点」，你走它才走；离终点 60 米内提示到达。
 * - 预览（没有定位）：松鼠按压缩过的时间把整条路线走一遍给你看，到了终点就停下等你。
 *
 * 位置每帧直接写 DOM（不经过 React）；只有「还剩多少米」变化时才通知外层更新横幅。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ARRIVE_RADIUS_M, distanceMeters, isFreshFix, type GeoFix } from "@/game/domain/geo";
import type { MapMeta } from "../types";

export type WalkerProgress = {
  mode: "live" | "preview";
  /** 0–1 */
  progress: number;
  /** 沿路线还剩多少米 */
  remaining: number;
};

export type RouteWalkerProps = {
  /** 路线，世界像素坐标 */
  coords: [number, number][];
  meters: number;
  minutes: number;
  meta: MapMeta;
  /** 终点经纬度，用来判断是否到达 */
  to: { lng: number; lat: number };
  /** 新鲜的设备定位；没有就走预览 */
  fix: GeoFix | null;
  onArrive?: () => void;
  onProgress?: (progress: WalkerProgress) => void;
};

type Path = { pts: [number, number][]; cum: number[]; total: number };

function buildPath(coords: [number, number][]): Path | null {
  if (coords.length < 2) return null;
  const pts: [number, number][] = [];
  const cum: number[] = [0];
  for (const [x, y] of coords) {
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(prev[0] - x, prev[1] - y) < 0.5) continue;
    pts.push([x, y]);
    if (prev) cum.push(cum[cum.length - 1] + Math.hypot(prev[0] - x, prev[1] - y));
  }
  return pts.length >= 2 ? { pts, cum, total: cum[cum.length - 1] } : null;
}

function pointAt(path: Path, t: number): [number, number] {
  const d = Math.min(Math.max(t, 0), 1) * path.total;
  for (let i = 1; i < path.pts.length; i += 1) {
    if (d <= path.cum[i] || i === path.pts.length - 1) {
      const seg = path.cum[i] - path.cum[i - 1];
      const k = seg > 0 ? (d - path.cum[i - 1]) / seg : 0;
      const [x0, y0] = path.pts[i - 1];
      const [x1, y1] = path.pts[i];
      return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
    }
  }
  return path.pts[path.pts.length - 1];
}

/** 把一个世界坐标点投影到路线上，返回它在路线上的比例 */
function projectOnto(path: Path, x: number, y: number): number {
  let best = { d: Infinity, t: 0 };
  for (let i = 1; i < path.pts.length; i += 1) {
    const [x0, y0] = path.pts[i - 1];
    const [x1, y1] = path.pts[i];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    const k = len2 > 0 ? Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / len2)) : 0;
    const px = x0 + dx * k;
    const py = y0 + dy * k;
    const d = Math.hypot(px - x, py - y);
    if (d < best.d) best = { d, t: (path.cum[i - 1] + Math.sqrt(len2) * k) / path.total };
  }
  return best.t;
}

const SPRITE_HEIGHT = 58;

export default function RouteWalker({ coords, meters, minutes, meta, to, fix, onArrive, onProgress }: RouteWalkerProps) {
  const path = useMemo(() => buildPath(coords), [coords]);
  const live = isFreshFix(fix);
  const [moving, setMoving] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const spriteRef = useRef<HTMLImageElement>(null);
  const arrivedRef = useRef(false);
  const lastLiveRef = useRef<{ t: number; at: number } | null>(null);

  // 松鼠的位置直接写进 DOM，不经过 React：每一帧只改两个 style，地图和整页都不用重渲染
  const place = useCallback(
    (t: number) => {
      if (!path) return;
      const [x, y] = pointAt(path, t);
      const [ax] = pointAt(path, t + Math.min(1, 6 / path.total));
      const anchor = anchorRef.current;
      const sprite = spriteRef.current;
      if (anchor) {
        anchor.style.left = `${x}px`;
        anchor.style.top = `${y}px`;
      }
      // 松鼠原图略朝左，往右走时镜像
      if (sprite) sprite.style.scale = ax - x > 0.01 ? "-1 1" : "1 1";
    },
    [path],
  );

  // 预览：按压缩过的时间把路线走一遍（最短 6 秒、最长 14 秒），到了终点就停下
  useEffect(() => {
    if (!path || live) return;
    onProgress?.({ mode: "preview", progress: 0, remaining: meters });
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      place(0);
      setMoving(false);
      return;
    }
    const duration = Math.min(14, Math.max(6, minutes * 3)) * 1000;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      place(t);
      if (t >= 1) setMoving(false);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    setMoving(true);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, live, minutes, place]);

  // 实时：定位一变就投影到路线上；只有真的挪了才迈腿
  useEffect(() => {
    if (!path || !live) return;
    const x = (fix.lng - meta.origin.lng) * meta.kx;
    const y = (meta.origin.lat - fix.lat) * meta.ky;
    const t = projectOnto(path, x, y);
    const prev = lastLiveRef.current;
    const moved = prev ? Math.abs(t - prev.t) * path.total * meta.metersPerPixel > 2 : false;
    // 两次定位之间超过 12 秒没动，就当作站住了
    const recent = prev ? fix.at - prev.at < 12_000 : false;
    lastLiveRef.current = { t, at: fix.at };
    place(t);
    setMoving(moved && recent);
    onProgress?.({ mode: "live", progress: t, remaining: Math.round(((1 - t) * meters) / 10) * 10 });
    if (!arrivedRef.current && distanceMeters(fix, to) <= ARRIVE_RADIUS_M) {
      arrivedRef.current = true;
      onArrive?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, live, fix?.lng, fix?.lat, fix?.at]);

  // 换了一条新路线就从头开始
  useEffect(() => {
    arrivedRef.current = false;
    lastLiveRef.current = null;
    place(0);
  }, [path, place]);

  if (!path) return null;
  return (
    <div ref={anchorRef} className="walker-anchor" style={{ left: path.pts[0][0], top: path.pts[0][1] }} aria-hidden="true">
      <div className={`walker-body${moving ? " is-walking" : ""}`}>
        <span className="walker-shadow" />
        <img
          ref={spriteRef}
          className="walker-sprite"
          src="/game/assets/mascot.png"
          alt=""
          draggable={false}
          width={SPRITE_HEIGHT * 0.64}
          height={SPRITE_HEIGHT}
        />
      </div>
    </div>
  );
}
