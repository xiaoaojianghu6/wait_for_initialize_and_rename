/**
 * 小队仓储。
 */

import type { DatabaseSync } from "node:sqlite";
import type { AvatarItem, AvatarLook, AvatarTone } from "../../domain/types";
import { queryAll, queryOne, text, type Row } from "./rows";

export type Squad = { id: string; name: string; motto: string };
export type SquadMember = { id: string; name: string; look: AvatarLook; tone: AvatarTone; item: AvatarItem };

function toSquad(row: Row): Squad {
  return { id: text(row, "id"), name: text(row, "name"), motto: text(row, "motto") };
}

function toMember(row: Row): SquadMember {
  return {
    id: text(row, "id"),
    name: text(row, "name"),
    look: text(row, "look") as AvatarLook,
    tone: text(row, "tone") as AvatarTone,
    item: text(row, "item") as AvatarItem,
  };
}

export function listSquads(db: DatabaseSync): Squad[] {
  return queryAll(db, "SELECT id, name, motto FROM squads ORDER BY seq ASC, id ASC").map(toSquad);
}

export function getSquad(db: DatabaseSync, id: string): Squad | null {
  const row = queryOne(db, "SELECT id, name, motto FROM squads WHERE id = ?", id);
  return row ? toSquad(row) : null;
}

/** 新建小队；seq 排在最后，列表里不会插到种子小队前面 */
export function insertSquad(db: DatabaseSync, input: { id: string; name: string; motto: string }): Squad {
  const row = queryOne(db, "SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM squads");
  const seq = Number(row?.next ?? 1);
  db.prepare("INSERT INTO squads (id, name, motto, seq) VALUES (?, ?, ?, ?)").run(
    input.id,
    input.name,
    input.motto,
    seq,
  );
  return { id: input.id, name: input.name, motto: input.motto };
}

/** 所有小队的成员，按小队 id 分组 */
export function listSquadMembers(db: DatabaseSync): Map<string, SquadMember[]> {
  const rows = queryAll(
    db,
    "SELECT squad_id, id, name, look, tone, item FROM players WHERE squad_id IS NOT NULL ORDER BY created_at ASC, id ASC",
  );
  const grouped = new Map<string, SquadMember[]>();
  for (const row of rows) {
    const squadId = text(row, "squad_id");
    const members = grouped.get(squadId) ?? [];
    members.push(toMember(row));
    grouped.set(squadId, members);
  }
  return grouped;
}
