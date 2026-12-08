/**
 * 我的车停在哪。
 *
 * 全校近一万辆电动车，最常忘的是「我停在哪个车棚」。这不是公共数据，
 * 所以只存在这台手机的 localStorage 里，不上传、不进 git、不跟别人共用。
 * 存的是 WGS-84 坐标，跟地图数据同一套坐标系，不需要转换。
 */

export type MyCar = {
  lng: number;
  lat: number;
  /** 记的时候顺带写下的位置描述，比如「南二舍充电棚东侧」 */
  label: string;
  /** 记录时刻，ISO 字符串 */
  at: string;
};

export const MY_CAR_KEY = "dili.mycar.v1";
export const MY_CAR_NAME = "我的车";

type Readable = { getItem(key: string): string | null };
type Writable = { setItem(key: string, value: string): void };
type Removable = { removeItem(key: string): void };

const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** 读出来要能挡住坏数据：手改过、旧版本、被别的应用写坏，都不该让地图挂 */
export function parseMyCar(raw: string | null): MyCar | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!isNum(o.lng) || !isNum(o.lat)) return null;
  if (o.lng < -180 || o.lng > 180 || o.lat < -90 || o.lat > 90) return null;
  return {
    lng: o.lng,
    lat: o.lat,
    label: typeof o.label === "string" ? o.label : "",
    at: typeof o.at === "string" ? o.at : "",
  };
}

export function loadMyCar(store: Readable): MyCar | null {
  try {
    return parseMyCar(store.getItem(MY_CAR_KEY));
  } catch {
    // Safari 隐私模式下读 localStorage 会抛，当作没记过
    return null;
  }
}

export function saveMyCar(store: Writable, car: MyCar): void {
  try {
    store.setItem(MY_CAR_KEY, JSON.stringify(car));
  } catch {
    // 存储满了或被禁用，记不下来就算了，不能让页面崩
  }
}

export function clearMyCar(store: Removable): void {
  try {
    store.removeItem(MY_CAR_KEY);
  } catch {
    // 同上
  }
}

/** 「我的车」「我的车位」「我车停哪了」都该命中这条私有记录 */
export function matchesMyCar(q: string): boolean {
  const s = q.trim();
  return s.includes("我的车") || s.includes("我的电动车") || s.includes("我车停");
}
