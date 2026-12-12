"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Cam } from "../types";

type Size = { w: number; h: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * 地图相机：世界坐标 (wx, wy) 落在视口 (wx*s + x, wy*s + y)。
 * 缩放范围 [fit, fit*maxZoom]，且世界始终盖住视口（不露底）。
 */
export function useCamera(world: { w: number; h: number } | null, maxZoom = 6) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [cam, setCam] = useState<Cam>({ x: 0, y: 0, s: 1 });
  const [dragging, setDragging] = useState(false);
  const [ready, setReady] = useState(false);

  const camRef = useRef(cam);
  camRef.current = cam;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const animRef = useRef<number | null>(null);
  const movedRef = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);

  const fit = useMemo(
    () => (world && size.w ? Math.max(size.w / world.w, size.h / world.h) : 1),
    [world, size.w, size.h],
  );
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const maxS = fit * maxZoom;

  const clampCam = useCallback(
    (c: Cam): Cam => {
      if (!world || !sizeRef.current.w) return c;
      const s = clamp(c.s, fitRef.current, fitRef.current * maxZoom);
      const { w, h } = sizeRef.current;
      return {
        s,
        x: clamp(c.x, w - world.w * s, 0),
        y: clamp(c.y, h - world.h * s, 0),
      };
    },
    [world, maxZoom],
  );

  const stop = useCallback(() => {
    if (animRef.current !== null) cancelAnimationFrame(animRef.current);
    animRef.current = null;
  }, []);

  // 视口尺寸
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // 浏览器在点击可聚焦元素（楼名标签/图钉按钮）时会滚动 overflow:hidden 的祖先
    // 把元素滚进视野——这会把整个地图连 UI 一起顶出屏幕。视口永远不该被滚动，
    // 一旦发生立即归零。
    const killScroll = () => {
      if (el.scrollLeft !== 0 || el.scrollTop !== 0) {
        el.scrollLeft = 0;
        el.scrollTop = 0;
      }
    };
    el.addEventListener("scroll", killScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", killScroll);
    };
  }, []);

  // 第一次量到尺寸就初始化相机；之后尺寸变化时保持视口中心的世界点不动。
  // 不能依赖 ResizeObserver 的首次回调来触发初始化（无头浏览器里它可能不触发）。
  const prevSize = useRef<Size>({ w: 0, h: 0 });
  const inited = useRef(false);
  useEffect(() => {
    if (!world || !size.w) return;
    if (!inited.current) {
      inited.current = true;
      prevSize.current = size;
      setCam(clampCam({ x: 0, y: 0, s: fit }));
      setReady(true);
      return;
    }
    const prev = prevSize.current;
    prevSize.current = size;
    if (prev.w === size.w && prev.h === size.h) return;
    const c = camRef.current;
    const ratio = fit / Math.max(prev.w / world.w, prev.h / world.h);
    const wx = (prev.w / 2 - c.x) / c.s;
    const wy = (prev.h / 2 - c.y) / c.s;
    const s = c.s * ratio;
    setCam(clampCam({ s, x: size.w / 2 - wx * s, y: size.h / 2 - wy * s }));
  }, [size, world, fit, clampCam]);

  useEffect(() => () => stop(), [stop]);

  const zoomAt = useCallback(
    (cx: number, cy: number, factor: number) => {
      stop();
      setCam((prev) => {
        const s = clamp(prev.s * factor, fitRef.current, fitRef.current * maxZoom);
        const k = s / prev.s;
        return clampCam({ s, x: cx - (cx - prev.x) * k, y: cy - (cy - prev.y) * k });
      });
    },
    [clampCam, maxZoom, stop],
  );

  const zoomBy = useCallback(
    (factor: number) => zoomAt(sizeRef.current.w / 2, sizeRef.current.h / 2, factor),
    [zoomAt],
  );

  /** 平滑飞到某个世界坐标（落在视口中心），s 省略则保持当前缩放 */
  const flyTo = useCallback(
    (to: { wx: number; wy: number; s?: number; ms?: number }) => {
      stop();
      const from = camRef.current;
      const { w, h } = sizeRef.current;
      const target = clampCam({
        s: to.s ?? from.s,
        x: w / 2 - to.wx * (to.s ?? from.s),
        y: h / 2 - to.wy * (to.s ?? from.s),
      });
      const ms = to.ms ?? 700;
      if (ms <= 0) {
        setCam(target);
        return;
      }
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        const e = 1 - Math.pow(1 - p, 3);
        setCam(
          clampCam({
            x: lerp(from.x, target.x, e),
            y: lerp(from.y, target.y, e),
            s: Math.exp(lerp(Math.log(from.s), Math.log(target.s), e)),
          }),
        );
        if (p < 1) animRef.current = requestAnimationFrame(step);
        else animRef.current = null;
      };
      animRef.current = requestAnimationFrame(step);
    },
    [clampCam, stop],
  );

  const fitAll = useCallback(() => {
    if (!world) return;
    const { w, h } = sizeRef.current;
    flyTo({ wx: world.w / 2, wy: world.h / 2, s: fitRef.current, ms: 600 });
  }, [flyTo, world]);

  // 滚轮缩放（以指针为中心），需要非 passive 才能 preventDefault
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = el.getBoundingClientRect();
      const unit = ev.deltaMode === 1 ? 32 : ev.deltaMode === 2 ? 400 : 1;
      const factor = Math.exp(-ev.deltaY * unit * (ev.ctrlKey ? 0.008 : 0.0016));
      zoomAt(ev.clientX - r.left, ev.clientY - r.top, clamp(factor, 0.5, 2));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      if (ev.button !== 0 && ev.pointerType === "mouse") return;
      // 新手势开始：无论落点是什么都要清掉上一手的“拖动过”标记。
      // 否则拖完地图再点楼栋/标签时，onLayerClick 会因为 movedRef 还是 true 而永久忽略点击。
      movedRef.current = false;
      // 点到按钮 / 链接 / 楼身命中区时不要开始拖拽，否则这些元素的 click 会被指针捕获吃掉
      // （capture 会把 click 事件重定向到 map-viewport，target 不再是楼身）
      if ((ev.target as Element | null)?.closest?.("button, a, [role='button'], [data-pid], [data-footprint], [data-bid]")) return;
      stop();
      // 合成事件/指针已释放时 capture 会抛 NotFoundError，不能让它打断拖拽初始化
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      movedRef.current = false;
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        const r = ev.currentTarget.getBoundingClientRect();
        pinch.current = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          cx: (a.x + b.x) / 2 - r.left,
          cy: (a.y + b.y) / 2 - r.top,
        };
      }
      setDragging(true);
    },
    [stop],
  );

  const onPointerMove = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      const prev = pointers.current.get(ev.pointerId);
      if (!prev) return;
      const r = ev.currentTarget.getBoundingClientRect();
      const cur = { x: ev.clientX, y: ev.clientY };
      pointers.current.set(ev.pointerId, cur);
      if (pointers.current.size === 1) {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        if (!movedRef.current && Math.hypot(dx, dy) < 3) return;
        movedRef.current = true;
        setCam((c) => clampCam({ s: c.s, x: c.x + dx, y: c.y + dy }));
        return;
      }
      if (pointers.current.size === 2 && pinch.current) {
        const [a, b] = [...pointers.current.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const cx = (a.x + b.x) / 2 - r.left;
        const cy = (a.y + b.y) / 2 - r.top;
        const p = pinch.current;
        const factor = clamp(dist / Math.max(1, p.dist), 0.7, 1.4);
        movedRef.current = true;
        // 上一帧双指中点下的世界坐标，缩放后要落回新的中点
        setCam((prev) => {
          const s = clamp(prev.s * factor, fitRef.current, fitRef.current * maxZoom);
          const wx = (p.cx - prev.x) / prev.s;
          const wy = (p.cy - prev.y) / prev.s;
          return clampCam({ s, x: cx - wx * s, y: cy - wy * s });
        });
        pinch.current = { dist, cx, cy };
      }
    },
    [clampCam, maxZoom],
  );

  const onPointerUp = useCallback((ev: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(ev.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      setDragging(false);
      movedRef.current = false;
    }
  }, []);

  const onDoubleClick = useCallback(
    (ev: React.MouseEvent<HTMLDivElement>) => {
      const r = ev.currentTarget.getBoundingClientRect();
      zoomAt(ev.clientX - r.left, ev.clientY - r.top, 1.7);
    },
    [zoomAt],
  );

  const onKeyDown = useCallback(
    (ev: React.KeyboardEvent<HTMLDivElement>) => {
      const step = 90;
      const pan = (dx: number, dy: number) => setCam((c) => clampCam({ s: c.s, x: c.x + dx, y: c.y + dy }));
      switch (ev.key) {
        case "ArrowLeft":
          pan(step, 0);
          break;
        case "ArrowRight":
          pan(-step, 0);
          break;
        case "ArrowUp":
          pan(0, step);
          break;
        case "ArrowDown":
          pan(0, -step);
          break;
        case "+":
        case "=":
          zoomBy(1.3);
          break;
        case "-":
        case "_":
          zoomBy(1 / 1.3);
          break;
        case "0":
          fitAll();
          break;
        default:
          return;
      }
      ev.preventDefault();
    },
    [clampCam, zoomBy, fitAll],
  );

  /** 视口中心对应的世界坐标 */
  const centerWorld = useCallback((): { wx: number; wy: number } => {
    const c = camRef.current;
    const { w, h } = sizeRef.current;
    return { wx: (w / 2 - c.x) / c.s, wy: (h / 2 - c.y) / c.s };
  }, []);

  return {
    viewportRef,
    size,
    cam,
    fit,
    ready,
    dragging,
    movedRef,
    zoomAt,
    zoomBy,
    flyTo,
    fitAll,
    centerWorld,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick, onKeyDown },
  };
}
