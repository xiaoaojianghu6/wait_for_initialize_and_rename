/**
 * 成就仓储：每个地点的称号每个玩家只能拿一次。
 */

import type { DatabaseSync } from "node:sqlite";
import type { Achievement } from "../../domain/types";
import { queryAll, queryOne, text, type Row } from "./rows";

function toAchievement(row: Row): Achievement {
  return { placeId: text(row, "place_id"), title: text(row, "title"), at: text(row, "at") };
}

export function listAchievements(db: DatabaseSync, playerId: string): Achievement[] {
  return queryAll(
    db,
    "SELECT place_id, title, at FROM achievements WHERE player_id = ? ORDER BY at ASC, place_id ASC",
    playerId,
  ).map(toAchievement);
}

export function hasAchievement(db: DatabaseSync, playerId: string, placeId: string): boolean {
  return (
    queryOne(db, "SELECT 1 AS ok FROM achievements WHERE player_id = ? AND place_id = ?", playerId, placeId) !== null
  );
}

export function insertAchievement(db: DatabaseSync, playerId: string, achievement: Achievement): void {
  db.prepare("INSERT OR IGNORE INTO achievements (player_id, place_id, title, at) VALUES (?, ?, ?, ?)").run(
    playerId,
    achievement.placeId,
    achievement.title,
    achievement.at,
  );
}
