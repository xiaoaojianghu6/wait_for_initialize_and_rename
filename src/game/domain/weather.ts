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

/** 顶栏天气条用的中文文案（open-meteo weather_code → 两三个字） */
export function weatherLabel(code: number, isDay: boolean): string {
  if (!Number.isInteger(code)) return "多云";
  if (code === 0) return isDay ? "晴" : "晴夜";
  if (code <= 2) return "少云";
  if (code === 3) return "阴";
  if (code === 45 || code === 48) return "雾";
  if (code >= 51 && code <= 57) return "毛毛雨";
  if (code >= 61 && code <= 67) return "雨";
  if (code >= 71 && code <= 77) return "雪";
  if (code >= 80 && code <= 82) return "阵雨";
  if (code >= 85 && code <= 86) return "阵雪";
  if (code >= 95) return "雷雨";
  return "多云";
}

/** 天气条图标名：跟 client/icons.tsx 的 24×24 线条图标一一对应 */
export function weatherIconName(code: number, isDay: boolean): string {
  if (!Number.isInteger(code)) return "cloud";
  if (code === 0) return isDay ? "sun" : "moon";
  if (code === 1) return isDay ? "sun" : "moon";
  if (code === 2) return "cloud-sun";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "rain";
  if (code >= 85 && code <= 86) return "snow";
  if (code >= 95) return "bolt";
  return "cloud";
}
