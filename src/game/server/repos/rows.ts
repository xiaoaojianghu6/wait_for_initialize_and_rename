/**
 * 查询小工具：把 node:sqlite 返回的行转成领域类型。
 */

import type { DatabaseSync, SQLInputValue, SQLOutputValue } from "node:sqlite";

export type Row = Record<string, SQLOutputValue>;

export function queryAll(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Row[] {
  return db.prepare(sql).all(...params);
}

export function queryOne(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): Row | null {
  return db.prepare(sql).get(...params) ?? null;
}

export function execute(db: DatabaseSync, sql: string, ...params: SQLInputValue[]): void {
  db.prepare(sql).run(...params);
}

export function text(row: Row, key: string): string {
  const value = row[key];
  return value === null || value === undefined ? "" : String(value);
}

export function nullableText(row: Row, key: string): string | null {
  const value = row[key];
  return value === null || value === undefined ? null : String(value);
}

export function numberOf(row: Row, key: string): number {
  return Number(row[key] ?? 0);
}
