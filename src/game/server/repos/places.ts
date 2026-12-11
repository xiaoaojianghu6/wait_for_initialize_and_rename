/**
 * 地点仓储：地点表是 places.json 的镜像，顺序按文件里的顺序。
 */

import type { DatabaseSync } from "node:sqlite";
import type { Place } from "../../domain/types";
import { numberOf, nullableText, queryAll, queryOne, text, type Row } from "./rows";

const PLACE_COLUMNS = "id, name, tier, blurb, category, kind, sprite, source, x, y, lng, lat, building";

function toPlace(row: Row): Place {
  return {
    id: text(row, "id"),
    name: text(row, "name"),
    tier: numberOf(row, "tier"),
    blurb: text(row, "blurb"),
    category: text(row, "category"),
    kind: text(row, "kind"),
    sprite: nullableText(row, "sprite"),
    source: text(row, "source"),
    x: numberOf(row, "x"),
    y: numberOf(row, "y"),
    lng: numberOf(row, "lng"),
    lat: numberOf(row, "lat"),
    building: nullableText(row, "building"),
  };
}

export function listPlaces(db: DatabaseSync): Place[] {
  return queryAll(db, `SELECT ${PLACE_COLUMNS} FROM places ORDER BY seq ASC`).map(toPlace);
}

export function getPlace(db: DatabaseSync, id: string): Place | null {
  const row = queryOne(db, `SELECT ${PLACE_COLUMNS} FROM places WHERE id = ?`, id);
  return row ? toPlace(row) : null;
}

export function findPlaceByName(db: DatabaseSync, name: string): Place | null {
  const row = queryOne(db, `SELECT ${PLACE_COLUMNS} FROM places WHERE name = ?`, name);
  return row ? toPlace(row) : null;
}

export function countPlaces(db: DatabaseSync): number {
  const row = queryOne(db, "SELECT COUNT(*) AS n FROM places");
  return row ? numberOf(row, "n") : 0;
}
