// 游戏客户端与接口共用的数据类型。字段名与 /api/game/* 的响应保持一致。

export type PlaceCategory = "landmark" | "college" | "teaching" | "dorm" | "canteen" | "sports";

export type Place = {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  blurb: string;
  category: PlaceCategory;
  kind: string;
  /** 地标精灵文件名（不含扩展名），没有则为 null */
  sprite: string | null;
  source: string;
  /** 画布像素坐标 */
  x: number;
  y: number;
  lng: number;
  lat: number;
};

export type MapMeta = {
  width: number;
  height: number;
  metersPerPixel: number;
  origin: { lng: number; lat: number };
  kx: number;
  ky: number;
};

export type Cam = { x: number; y: number; s: number };

/** 接口统一信封 */
export type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
