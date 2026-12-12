/**
 * 删库重建：pnpm db:reset
 *
 * 删掉数据库文件（含 WAL 和 SHM），再按「迁移 + 种子」重新来一遍。
 */

import { rmSync } from "node:fs";
import { resolveDbPath } from "../../src/game/server/sqlite";
import { runSeed } from "./lib/run";

const file = resolveDbPath();
for (const suffix of ["", "-wal", "-shm"]) {
  rmSync(`${file}${suffix}`, { force: true });
}
console.log(`已删除旧数据库：${file}`);

runSeed();
