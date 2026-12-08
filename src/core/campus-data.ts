/**
 * 读 campus/*.json 的统一入口。
 *
 * 这些文件由 scripts/build-campus.ts 生成，几百 KB，每次请求重读磁盘的开销
 * 可以忽略；但进程内缓存能让匹配引擎省掉重复解析。
 *
 * 开发环境不缓存：改完数据不用重启服务就能看到效果。
 * 生产环境缓存：数据是构建期产物，不会变。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const cache = new Map<string, unknown>();

export function readCampusJson<T>(name: string): T {
  if (process.env.NODE_ENV !== "development") {
    const hit = cache.get(name);
    if (hit) return hit as T;
  }
  const value = JSON.parse(readFileSync(join(process.cwd(), "campus", name), "utf8")) as T;
  cache.set(name, value);
  return value;
}
