/**
 * 信件仓储：本轮只有种子灌进来的 NPC 信件，只读。
 */

import type { DatabaseSync } from "node:sqlite";
import { queryAll, text, type Row } from "./rows";

export type Letter = {
  id: string;
  placeId: string;
  placeName: string;
  fromName: string;
  title: string;
  body: string;
  createdAt: string;
};

function toLetter(row: Row): Letter {
  return {
    id: text(row, "id"),
    placeId: text(row, "place_id"),
    placeName: text(row, "place_name"),
    fromName: text(row, "from_name"),
    title: text(row, "title"),
    body: text(row, "body"),
    createdAt: text(row, "created_at"),
  };
}

export function listLetters(db: DatabaseSync): Letter[] {
  return queryAll(
    db,
    `SELECT l.id, l.place_id, p.name AS place_name, l.from_name, l.title, l.body, l.created_at
     FROM mail_letters l JOIN places p ON p.id = l.place_id
     ORDER BY l.seq ASC, l.id ASC`,
  ).map(toLetter);
}
