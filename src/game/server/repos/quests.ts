/**
 * 委托进度仓储。
 *
 * 没有行 = 没接取；progress 是已完成的步数；claimed=1 是已领章。
 */

import type { DatabaseSync } from "node:sqlite";
import type { QuestProgress } from "../../domain/quest";
import { numberOf, queryAll, queryOne, text } from "./rows";

export function listProgress(db: DatabaseSync, playerId: string): Record<string, QuestProgress> {
  const progress: Record<string, QuestProgress> = {};
  for (const row of queryAll(db, "SELECT quest_id, progress, claimed FROM quest_progress WHERE player_id = ?", playerId)) {
    progress[text(row, "quest_id")] = numberOf(row, "claimed") === 1 ? "claimed" : numberOf(row, "progress");
  }
  return progress;
}

export function getProgress(db: DatabaseSync, playerId: string, questId: string): QuestProgress | undefined {
  const row = queryOne(
    db,
    "SELECT progress, claimed FROM quest_progress WHERE player_id = ? AND quest_id = ?",
    playerId,
    questId,
  );
  if (!row) return undefined;
  return numberOf(row, "claimed") === 1 ? "claimed" : numberOf(row, "progress");
}

/** 写入进度；已经领过章的委托不会被改回去 */
export function saveProgress(
  db: DatabaseSync,
  playerId: string,
  questId: string,
  progress: number,
  acceptedAt: string,
): void {
  db.prepare(
    `INSERT INTO quest_progress (player_id, quest_id, progress, claimed, accepted_at)
     VALUES (?, ?, ?, 0, ?)
     ON CONFLICT(player_id, quest_id) DO UPDATE SET progress = excluded.progress WHERE quest_progress.claimed = 0`,
  ).run(playerId, questId, progress, acceptedAt);
}

export function markClaimed(db: DatabaseSync, playerId: string, questId: string, claimedAt: string): void {
  db.prepare(
    "UPDATE quest_progress SET claimed = 1, claimed_at = ? WHERE player_id = ? AND quest_id = ? AND claimed = 0",
  ).run(claimedAt, playerId, questId);
}

/** 已领章的委托和领章时间 */
export function listClaimed(db: DatabaseSync, playerId: string): { questId: string; at: string }[] {
  return queryAll(
    db,
    "SELECT quest_id, claimed_at FROM quest_progress WHERE player_id = ? AND claimed = 1 ORDER BY claimed_at ASC",
    playerId,
  ).map((row) => ({ questId: text(row, "quest_id"), at: text(row, "claimed_at") }));
}
