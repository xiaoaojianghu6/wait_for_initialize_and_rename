/**
 * SQLite 连接和事务的底层封装。
 *
 * 用 Node 内置的 node:sqlite（Node 24 起自带），不需要任何编译步骤。
 * 并发靠三件事：WAL 日志、busy_timeout 等待锁、写操作放进 BEGIN IMMEDIATE 事务。
 */

import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/** 数据库文件位置：默认 data/game/app.db，可用环境变量 GAME_DB_PATH 覆盖 */
export function resolveDbPath(): string {
  const override = process.env.GAME_DB_PATH?.trim();
  return override ? path.resolve(override) : path.join(process.cwd(), "data", "game", "app.db");
}

export function openSqlite(file: string): DatabaseSync {
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA synchronous = NORMAL");
  return db;
}

let savepointSeq = 0;

/**
 * 在事务里执行一段写操作：成功提交，出错回滚。
 * 已经在外层事务里时用 SAVEPOINT，这样嵌套调用不会把外层事务提交掉。
 */
export function withTransaction<T>(db: DatabaseSync, run: () => T): T {
  if (db.isTransaction) {
    const name = `postman_sp_${++savepointSeq}`;
    db.exec(`SAVEPOINT ${name}`);
    try {
      const result = run();
      db.exec(`RELEASE ${name}`);
      return result;
    } catch (error) {
      db.exec(`ROLLBACK TO ${name}`);
      db.exec(`RELEASE ${name}`);
      throw error;
    }
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}
