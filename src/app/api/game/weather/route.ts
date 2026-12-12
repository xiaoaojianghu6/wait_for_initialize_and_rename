import { NextResponse } from "next/server";

/**
 * 校园天气：open-meteo 免费接口，不需要 key。
 * 目的是给顶栏那个天气位一个真实数字，拿不到就直接报错，前端隐藏即可。
 */

type Bucket = { temp: number; code: number; isDay: boolean; at: number };
let cache: Bucket | null = null;
const TTL = 30 * 60 * 1000;

const HUST = { lat: 30.5129, lng: 114.4212 };

async function fetchWeather(): Promise<Bucket> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${HUST.lat}&longitude=${HUST.lng}` +
    `&current=temperature_2m,weather_code,is_day&timezone=Asia%2FShanghai`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`open-meteo ${res.status}`);
  const json = (await res.json()) as {
    current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
  };
  const c = json.current;
  if (typeof c?.temperature_2m !== "number" || typeof c.weather_code !== "number") {
    throw new Error("open-meteo 返回格式不对");
  }
  return { temp: Math.round(c.temperature_2m), code: c.weather_code, isDay: c.is_day !== 0, at: Date.now() };
}

export async function GET() {
  try {
    if (!cache || Date.now() - cache.at > TTL) cache = await fetchWeather();
    return NextResponse.json({ ok: true, data: { ...cache, source: "open-meteo" } });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: { code: "WEATHER_UNAVAILABLE", message: err instanceof Error ? err.message : "天气拿不到" } },
      { status: 502 },
    );
  }
}
