/**
 * 命令行脚本共用的执行体：打开库、跑迁移、按需灌种子。
 */

import { openSqlite, resolveDbPath } from "../../../src/game/server/sqlite";
import { migrate } from "./migrate";
import { readPlacesFile } from "./places";
import { seedDatabase, type SeedReport } from "./seed";

function openMigrated(): ReturnType<typeof openSqlite> {
  const file = resolveDbPath();
  const db = openSqlite(file);
  try {
    const ran = migrate(db);
    console.log(`数据库：${file}`);
    console.log(ran.length > 0 ? `已执行迁移：${ran.join("、")}` : "没有新的迁移");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function runMigrate(): void {
  openMigrated().close();
}

export function runSeed(): SeedReport {
  const file = readPlacesFile();
  if (!file || file.places.length === 0) {
    throw new Error("读不到地点表 public/game/data/places.json，先运行 pnpm game:map 生成");
  }

  const db = openMigrated();
  try {
    const report = seedDatabase(db, file.places);
    console.log(
      `种子完成：地点 ${report.places} 个，玩家 ${report.players} 个，故事 ${report.stories} 条，` +
        `补充故事 ${report.autoStories} 条，信件 ${report.letters} 封`,
    );
    for (const item of report.skipped) console.log(`跳过：${item}`);
    return report;
  } finally {
    db.close();
  }
}
