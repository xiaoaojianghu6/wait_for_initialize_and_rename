import { weatherStamp, type WeatherStamp } from "@/game/domain";

/**
 * 服务端天气：open-meteo 免费接口，不需要 key。
 * 只用来决定「这枚限定章该不该盖」，拿不到就当没有天气，游戏照常。
 */

const HUST = { lat: 30.5129, lng: 114.4212 };
const TTL = 30 * 60 * 1000;

type Cached = { code: number; temp: number; at: number };
let cache: Cached | null = null;

export async function currentWeather(): Promise<Cached> {
  // 本地演示/联调可以用 GAME_WEATHER_CODE 固定天气（例如 61 = 下雨），不写进任何生产路径
  const forced = Number(process.env.GAME_WEATHER_CODE);
  if (Number.isInteger(forced) && process.env.GAME_WEATHER_CODE) {
    return { code: forced, temp: 0, at: Date.now() };
  }
  if (cache && Date.now() - cache.at < TTL) return cache;
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${HUST.lat}&longitude=${HUST.lng}` +
    `&current=temperature_2m,weather_code&timezone=Asia%2FShanghai`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`open-meteo ${res.status}`);
  const json = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
  const code = json.current?.weather_code;
  const temp = json.current?.temperature_2m;
  if (typeof code !== "number" || typeof temp !== "number") throw new Error("open-meteo 格式不对");
  cache = { code, temp: Math.round(temp), at: Date.now() };
  return cache;
}

/** 当前天气对应的限定章；接口挂了就返回 null */
export async function currentWeatherStamp(): Promise<WeatherStamp | null> {
  try {
    const weather = await currentWeather();
    return weatherStamp(weather.code);
  } catch {
    return null;
  }
}
