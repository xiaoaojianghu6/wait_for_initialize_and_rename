"use client";

/**
 * 浏览器定位：一次定位（定位按钮）与持续跟随（导航途中）。
 *
 * 只负责拿坐标和权限状态，不关心坐标画在地图哪里、算不算在现场——
 * 那些分别交给地图组件和领域规则（domain/geo）。
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { GeoFix } from "@/game/domain/geo";

export type GeoStatus = "idle" | "requesting" | "ok" | "denied" | "unavailable";
export type LocateFailure = "denied" | "unavailable" | "timeout";
export type LocateResult = { fix: GeoFix } | { error: LocateFailure };

const ONE_SHOT: PositionOptions = { enableHighAccuracy: true, timeout: 8000, maximumAge: 10_000 };
const FOLLOW: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 4_000 };

const toFix = (pos: GeolocationPosition): GeoFix => ({
  lng: pos.coords.longitude,
  lat: pos.coords.latitude,
  accuracy: pos.coords.accuracy,
  at: pos.timestamp || Date.now(),
});

const toFailure = (err: GeolocationPositionError): LocateFailure =>
  err.code === err.PERMISSION_DENIED ? "denied" : err.code === err.TIMEOUT ? "timeout" : "unavailable";

export function useGeolocation() {
  const supported = typeof navigator !== "undefined" && typeof navigator.geolocation !== "undefined";
  const [status, setStatus] = useState<GeoStatus>(supported ? "idle" : "unavailable");
  const [fix, setFix] = useState<GeoFix | null>(null);
  const [watching, setWatching] = useState(false);
  const watchId = useRef<number | null>(null);

  /** 拿一次位置。成功返回坐标，失败返回原因（拒绝授权 / 不可用 / 超时） */
  const locate = useCallback((): Promise<LocateResult> => {
    if (!supported) {
      setStatus("unavailable");
      return Promise.resolve({ error: "unavailable" });
    }
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: LocateResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      setStatus("requesting");
      try {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const f = toFix(pos);
            setFix(f);
            setStatus("ok");
            finish({ fix: f });
          },
          (err) => {
            setStatus(toFailure(err) === "denied" ? "denied" : "unavailable");
            finish({ error: toFailure(err) });
          },
          ONE_SHOT,
        );
      } catch {
        setStatus("unavailable");
        finish({ error: "unavailable" });
      }
      // 个别环境（非安全来源）不回调也不报错，这里兜个底，别让界面一直转
      window.setTimeout(() => {
        setStatus((current) => (current === "requesting" ? "unavailable" : current));
        finish({ error: "timeout" });
      }, 9000);
    });
  }, [supported]);

  /** 导航途中持续跟随；已经在跟随就不重复开 */
  const startWatch = useCallback(() => {
    if (!supported || watchId.current !== null) return;
    try {
      watchId.current = navigator.geolocation.watchPosition(
        (pos) => {
          setFix(toFix(pos));
          setStatus("ok");
        },
        (err) => setStatus(toFailure(err) === "denied" ? "denied" : "unavailable"),
        FOLLOW,
      );
      setWatching(true);
    } catch {
      setStatus("unavailable");
    }
  }, [supported]);

  const stopWatch = useCallback(() => {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    setWatching(false);
  }, []);

  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
  }, []);

  return { supported, status, fix, watching, locate, startWatch, stopWatch };
}

/** 定位失败时给用户看的一句话 */
export function locateFailureMessage(error: LocateFailure): string {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "这个地址不是安全来源，浏览器不提供定位；用 localhost 或 https 打开就能用";
  }
  if (error === "denied") return "没有拿到定位权限，可以在浏览器地址栏的权限设置里打开";
  if (error === "timeout") return "定位超时了，稍后再试一次";
  return "这台设备暂时拿不到定位";
}
