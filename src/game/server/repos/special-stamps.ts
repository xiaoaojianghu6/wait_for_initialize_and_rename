import type { DatabaseSync } from "node:sqlite";
import type { WeatherStamp } from "@/game/domain";

export type SpecialStamp = WeatherStamp & { day: string; at: string };

/** 盖一枚限定章；同一天同一种天气已经有了就不重复盖 */
export function insertSpecialStamp(db: DatabaseSync, playerId: string, stamp: WeatherStamp, day: string, at: string): boolean {
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO special_stamps (player_id, day, kind, title, art, at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(playerId, day, stamp.kind, stamp.title, stamp.art, at);
  return Number(info.changes) > 0;
}

/** 某玩家的全部限定章，新盖的在前 */
export function listSpecialStamps(db: DatabaseSync, playerId: string): SpecialStamp[] {
  const rows = db
    .prepare(`SELECT day, kind, title, art, at FROM special_stamps WHERE player_id = ? ORDER BY at DESC`)
    .all(playerId) as Array<{ day: string; kind: string; title: string; art: string; at: string }>;
  return rows.map((row) => ({ day: row.day, kind: row.kind, title: row.title, art: row.art, at: row.at }));
}
