"use client";

import { useEffect, useState } from "react";

/**
 * 队友原型的经典脚本（IIFE，挂在 window 上）按顺序加载：
 * avatar-sprites.js → window.CampusLooks.sprite
 * profile-stamps.js → window.campusStamp
 * gear-keys.js      → window.installCampusKeys
 * photo-booth.js    → window.openCampusBooth
 */
const VENDOR = ["/game/avatar-sprites.js", "/game/profile-stamps.js", "/game/gear-keys.js", "/game/photo-booth.js"];

declare global {
  interface Window {
    CampusLooks?: { sprite: (o: { look: string; tone: string; item: string }, pose?: string) => string };
    campusStamp?: (id: string) => string;
    installCampusKeys?: () => void;
    openCampusBooth?: (o: unknown) => void;
  }
}

let loading: Promise<void> | null = null;

function loadVendor(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (loading) return loading;
  loading = VENDOR.reduce(
    (chain, src) =>
      chain.then(
        () =>
          new Promise<void>((resolve) => {
            if (document.querySelector(`script[src="${src}"]`)) return resolve();
            const el = document.createElement("script");
            el.src = src;
            el.onload = () => resolve();
            el.onerror = () => resolve(); // 缺一个不阻塞其余
            document.head.appendChild(el);
          }),
      ),
    Promise.resolve(),
  );
  return loading;
}

export function useVendorScripts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    loadVendor().then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

export function avatarSvg(options: { look: string; tone: string; item: string }, pose = "idle"): string {
  if (typeof window === "undefined" || !window.CampusLooks) return "";
  return window.CampusLooks.sprite(options, pose);
}

export function stampSvg(id: string): string {
  if (typeof window === "undefined" || !window.campusStamp) return "";
  return window.campusStamp(id);
}
