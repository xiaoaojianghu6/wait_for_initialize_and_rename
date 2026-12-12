/**
 * 读取游戏用的静态数据：地点表和地图元信息。
 *
 * 地点表会被重新生成，字段可能多出 kind / sprite / source，所以这里按
 * 「已知字段给默认值、未知字段忽略」处理，地点 id 一律从文件里读，不写死。
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const PLACES_FILE = "public/game/data/places.json";
export const MAP_META_FILE = "public/game/data/map-meta.json";

const PlaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tier: z.number().int().default(2),
  blurb: z.string().default(""),
  category: z.string().default(""),
  kind: z.string().default(""),
  sprite: z.string().nullable().default(null),
  source: z.string().default(""),
  x: z.number(),
  y: z.number(),
  lng: z.number(),
  lat: z.number(),
  building: z.string().nullable().default(null),
});

const PlacesFileSchema = z.object({ places: z.array(PlaceSchema) });

export type PlaceInput = z.infer<typeof PlaceSchema>;

export type PlacesFile = {
  places: PlaceInput[];
  /** 文件指纹：内容变了才会触发地点表同步 */
  fingerprint: string;
};

function resolveDataPath(file: string): string {
  return path.isAbsolute(file) ? file : path.join(process.cwd(), file);
}

/** 读地点表；文件不存在或格式不对就返回 null，由调用方决定怎么办 */
export function readPlacesFile(file: string = PLACES_FILE): PlacesFile | null {
  try {
    const full = resolveDataPath(file);
    const stat = statSync(full);
    const parsed = PlacesFileSchema.parse(JSON.parse(readFileSync(full, "utf8")));

    const places: PlaceInput[] = [];
    const seen = new Set<string>();
    for (const place of parsed.places) {
      if (seen.has(place.id)) continue;
      seen.add(place.id);
      places.push(place);
    }

    return { places, fingerprint: `${stat.size}:${Math.round(stat.mtimeMs)}` };
  } catch (error) {
    console.warn(`[db] 读不到地点表 ${file}：${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** 读地图元信息，原样透传给前端；读不到就返回 null */
export function readMapMeta(file: string = MAP_META_FILE): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(resolveDataPath(file), "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
