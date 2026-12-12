/**
 * 到访仓储：同地点同一天只有一行。
 */

import type { DatabaseSync } from "node:sqlite";
import type { Visit } from "../../domain/types";
import { numberOf, queryAll, text, type Row } from "./rows";

function toVisit(row: Row): Visit {
  return {
    placeId: text(row, "place_id"),
    at: text(row, "at"),
    day: text(row, "day"),
    kind: text(row, "kind"),
    geoM: row.geo_m === null || row.geo_m === undefined ? null : numberOf(row, "geo_m"),
    onsite: numberOf(row, "onsite") === 1,
  };
}

export function listVisits(db: DatabaseSync, playerId: string): Visit[] {
  return queryAll(
    db,
    "SELECT place_id, at, day, kind, geo_m, onsite FROM visits WHERE player_id = ? ORDER BY at ASC",
    playerId,
  ).map(toVisit);
}

/** 我在某个地点的到访记录，最近的在前 */
export function listVisitsAtPlace(db: DatabaseSync, playerId: string, placeId: string): Visit[] {
  return queryAll(
    db,
    "SELECT place_id, at, day, kind, geo_m, onsite FROM visits WHERE player_id = ? AND place_id = ? ORDER BY at DESC",
    playerId,
    placeId,
  ).map(toVisit);
}

export type VisitGeo = { meters: number; onsite: boolean };

export function insertVisit(db: DatabaseSync, playerId: string, visit: Visit, geo: VisitGeo | null = null): void {
  db.prepare(
    "INSERT INTO visits (player_id, place_id, day, at, kind, geo_m, onsite) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(playerId, visit.placeId, visit.day, visit.at, visit.kind, geo ? geo.meters : null, geo?.onsite ? 1 : 0);
}

/** 今天已经记过一次到访，之后才拿到现场定位：把那条记录升级为「现场」 */
export function markVisitOnsite(db: DatabaseSync, playerId: string, placeId: string, day: string, geo: VisitGeo): void {
  db.prepare(
    "UPDATE visits SET geo_m = ?, onsite = 1, kind = 'onsite' WHERE player_id = ? AND place_id = ? AND day = ? AND onsite = 0",
  ).run(geo.meters, playerId, placeId, day);
}

/** 每个地点的总到访人次 */
export function countVisitsByPlace(db: DatabaseSync): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of queryAll(db, "SELECT place_id, COUNT(*) AS n FROM visits GROUP BY place_id")) {
    counts.set(text(row, "place_id"), numberOf(row, "n"));
  }
  return counts;
}

/** 所有玩家各自去过哪些地点：用来算「同行」推荐 */
export function visitedByPlayer(db: DatabaseSync): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const row of queryAll(db, "SELECT player_id, place_id FROM visits")) {
    const playerId = text(row, "player_id");
    const set = out.get(playerId) ?? new Set<string>();
    set.add(text(row, "place_id"));
    out.set(playerId, set);
  }
  return out;
}

/** 某一天所有人的到访（小队路线算进度用） */
export function visitsOnDay(db: DatabaseSync, day: string): Map<string, Set<string>> {
  const rows = queryAll(db, "SELECT player_id, place_id FROM visits WHERE day = ?", day) as Array<{
    player_id: string;
    place_id: string;
  }>;
  const grouped = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = grouped.get(row.player_id) ?? new Set<string>();
    set.add(row.place_id);
    grouped.set(row.player_id, set);
  }
  return grouped;
}
