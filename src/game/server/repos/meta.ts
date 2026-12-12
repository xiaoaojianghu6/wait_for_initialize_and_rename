/**
 * 杂项键值：记录地点表文件的指纹等。
 */

import type { DatabaseSync } from "node:sqlite";
import { execute, queryOne, text } from "./rows";

export function getMeta(db: DatabaseSync, key: string): string | null {
  const row = queryOne(db, "SELECT value FROM app_meta WHERE key = ?", key);
  return row ? text(row, "value") : null;
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  execute(
    db,
    `INSERT INTO app_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value,
  );
}
