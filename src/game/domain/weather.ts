/**
 * 天气限定章：只有在特定天气里到访才盖得到。
 *
 * 纯函数，只认 open-meteo 的 weather_code，方便单测；
 * 取天气、写库都在服务端做，这里不碰网络。
 */

export type WeatherStamp = { kind: string; title: string; art: string };

/** 阴晴不盖章；只有雨、雪、雾、雷这几类才给限定戳 */
export function weatherStamp(code: number): WeatherStamp | null {
  if (!Number.isInteger(code)) return null;
  if (code >= 95) return { kind: "thunder", title: "雷雨章", art: "ribbon" };
  if (code >= 71 && code <= 77) return { kind: "snow", title: "踏雪章", art: "ribbon" };
  if (code === 85 || code === 86) return { kind: "snow", title: "踏雪章", art: "ribbon" };
  if (code === 45 || code === 48) return { kind: "fog", title: "雾行章", art: "ribbon" };
  if (code >= 51 && code <= 67) return { kind: "rain", title: "听雨章", art: "ribbon" };
  if (code >= 80 && code <= 82) return { kind: "rain", title: "听雨章", art: "ribbon" };
  return null;
}
