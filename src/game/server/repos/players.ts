/**
 * 玩家仓储。
 */

import type { DatabaseSync } from "node:sqlite";
import type { AvatarItem, AvatarLook, AvatarTone, Player } from "../../domain/types";
import { nullableText, numberOf, queryAll, queryOne, text, type Row } from "./rows";

const PLAYER_COLUMNS =
  "id, name, look, tone, item, squad_id, title_place_id, current_place_id, demo, created_at";

function toPlayer(row: Row): Player {
  return {
    id: text(row, "id"),
    name: text(row, "name"),
    look: text(row, "look") as AvatarLook,
    tone: text(row, "tone") as AvatarTone,
    item: text(row, "item") as AvatarItem,
    squadId: nullableText(row, "squad_id"),
    titlePlaceId: text(row, "title_place_id"),
    currentPlaceId: nullableText(row, "current_place_id"),
    demo: numberOf(row, "demo") === 1,
    createdAt: text(row, "created_at"),
  };
}

export function getPlayer(db: DatabaseSync, id: string): Player | null {
  const row = queryOne(db, `SELECT ${PLAYER_COLUMNS} FROM players WHERE id = ?`, id);
  return row ? toPlayer(row) : null;
}

export function listPlayers(db: DatabaseSync): Player[] {
  return queryAll(db, `SELECT ${PLAYER_COLUMNS} FROM players ORDER BY created_at ASC, id ASC`).map(toPlayer);
}

/** 可以在演示身份切换里选的玩家 */
export function listDemoPlayers(db: DatabaseSync): Player[] {
  return queryAll(db, `SELECT ${PLAYER_COLUMNS} FROM players WHERE demo = 1 ORDER BY created_at ASC, id ASC`).map(
    toPlayer,
  );
}

export function insertPlayer(db: DatabaseSync, player: Player): void {
  db.prepare(
    `INSERT INTO players (id, name, look, tone, item, squad_id, title_place_id, current_place_id, demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    player.id,
    player.name,
    player.look,
    player.tone,
    player.item,
    player.squadId,
    player.titlePlaceId,
    player.currentPlaceId,
    player.demo ? 1 : 0,
    player.createdAt,
  );
}

export function updatePlayerProfile(
  db: DatabaseSync,
  id: string,
  profile: { name: string; look: AvatarLook; tone: AvatarTone; item: AvatarItem },
): void {
  db.prepare("UPDATE players SET name = ?, look = ?, tone = ?, item = ? WHERE id = ?").run(
    profile.name,
    profile.look,
    profile.tone,
    profile.item,
    id,
  );
}

export function updatePlayerSquad(db: DatabaseSync, id: string, squadId: string | null): void {
  db.prepare("UPDATE players SET squad_id = ? WHERE id = ?").run(squadId, id);
}

export function updatePlayerTitle(db: DatabaseSync, id: string, titlePlaceId: string): void {
  db.prepare("UPDATE players SET title_place_id = ? WHERE id = ?").run(titlePlaceId, id);
}

/** 当前所在地点：最近一次到访确认的地点，切换身份时清空 */
export function updateCurrentPlace(db: DatabaseSync, id: string, placeId: string | null): void {
  db.prepare("UPDATE players SET current_place_id = ? WHERE id = ?").run(placeId, id);
}
