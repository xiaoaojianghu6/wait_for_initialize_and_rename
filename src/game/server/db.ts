/**
 * 运行时数据库入口：打开连接、跑迁移、让地点表跟上 places.json。
 *
 * 应用第一次用到数据库时才真正打开文件，所以构建期不会碰到它。
 */

import type { DatabaseSync } from "node:sqlite";
import { migrate } from "../../../scripts/db/lib/migrate";
import { PLACES_FILE, readPlacesFile } from "../../../scripts/db/lib/places";
import { seedContent, syncPlaces } from "../../../scripts/db/lib/seed";
import { getMeta, setMeta } from "./repos/meta";
import { countPlaces } from "./repos/places";
import { countStories } from "./repos/stories";
import { openSqlite, resolveDbPath } from "./sqlite";

const PLACES_FINGERPRINT_KEY = "places_fingerprint";

export type GameDatabase = {
  db: DatabaseSync;
  /** 地点表文件；传 null 表示不读文件（测试用固定地点） */
  placesFile: string | null;
};

/**
 * 让库里的地点表和 places.json 保持一致：文件指纹变了就同步，库里一条故事都没有就补演示内容。
 * 文件读不到或者读出来是空的，就保持原样，不清库。
 */
export function refreshPlaces(db: DatabaseSync, placesFile: string): void {
  const file = readPlacesFile(placesFile);
  if (!file || file.places.length === 0) return;

  if (getMeta(db, PLACES_FINGERPRINT_KEY) !== file.fingerprint || countPlaces(db) === 0) {
    syncPlaces(db, file.places);
    setMeta(db, PLACES_FINGERPRINT_KEY, file.fingerprint);
  }
  if (countStories(db) === 0) seedContent(db, file.places);
}

export function openGameDatabase(
  file: string = resolveDbPath(),
  options: { placesFile?: string | null } = {},
): GameDatabase {
  const db = openSqlite(file);
  migrate(db);
  const placesFile = options.placesFile === undefined ? PLACES_FILE : options.placesFile;
  if (placesFile) refreshPlaces(db, placesFile);
  return { db, placesFile };
}

// 挂在 globalThis 上，开发时热更新不会把连接丢掉重开
const globalForDb = globalThis as typeof globalThis & { __postmanDatabase?: GameDatabase };

export function getGameDatabase(): GameDatabase {
  if (!globalForDb.__postmanDatabase) {
    globalForDb.__postmanDatabase = openGameDatabase();
  }
  return globalForDb.__postmanDatabase;
}
