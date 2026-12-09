/**
 * JSON 文件存储。
 *
 * MVP 用文件，不引数据库。接口做成「读全部 / 写全部」，以后换成 SQLite 或
 * Postgres 只需要换掉这个文件，调用方不动。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export class JsonStore<T> {
  constructor(
    private path: string,
    private fallback: T,
  ) {}

  read(): T {
    if (!existsSync(this.path)) return this.fallback;
    try {
      return JSON.parse(readFileSync(this.path, "utf8")) as T;
    } catch {
      // 文件坏了宁可退回空状态，也不要让整个页面崩
      return this.fallback;
    }
  }

  write(value: T): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(value, null, 2));
  }
}
