/**
 * 页面和服务端接口之间的小工具：请求封装、时间格式、身份 id。
 * 身份是演示级的：浏览器本地生成一个 id 存 localStorage，每次请求带上。
 */

import type { Item } from "@/matching/item";

export const VIEWER_KEY = "renhe-profile-id";

export function newViewerId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function readViewer(): string {
  try {
    const saved = window.localStorage.getItem(VIEWER_KEY);
    if (saved) return saved;
    const fresh = newViewerId();
    window.localStorage.setItem(VIEWER_KEY, fresh);
    return fresh;
  } catch {
    return newViewerId();
  }
}

export function writeViewer(id: string): void {
  try {
    window.localStorage.setItem(VIEWER_KEY, id);
  } catch {
    // 隐私模式下写不进去也能用，只是刷新后身份会变
  }
}

/** 调人和层的接口：自动带身份头，失败时把 { error } 变成异常 */
export async function call<T>(path: string, viewer: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      "x-profile-id": viewer,
      ...(init?.headers ?? {}),
    },
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as { error?: unknown } | null)?.error;
    throw new Error(typeof error === "string" ? error : `请求失败（${response.status}）`);
  }
  return data as T;
}

export const clock = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function windowOf(item: Item): string {
  return `${clock.format(new Date(item.whenStart))} 到 ${clock.format(new Date(item.whenEnd))}`;
}

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** datetime-local 输入框的值：现在往后 offsetHours 小时，取整到半小时 */
export function localInput(offsetHours: number): string {
  const date = new Date(Date.now() + offsetHours * 3600_000);
  date.setSeconds(0, 0);
  date.setMinutes(date.getMinutes() < 30 ? 30 : 60);
  return toLocalInput(date);
}

/** 任意时刻 → datetime-local 输入框的值（本地时区） */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
