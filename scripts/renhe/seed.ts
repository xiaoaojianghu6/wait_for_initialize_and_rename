/**
 * `pnpm renhe:seed`：把演示数据写进 data/（默认当前目录下的 data，可用 RENHE_DATA_DIR 改）。
 * 需要 campus/places.json 来把地点名换成地点 id；没有也能跑，只是步行时间展示不出来。
 */

import { resolve } from "node:path";
import { buildSeed } from "../../seed/seed";
import { listItems, listInterests, listProfiles, replaceAll } from "../../src/matching/store";
import { loadPlaces } from "../../src/map/places/search";

const dir = process.env.RENHE_DATA_DIR ?? resolve(process.cwd(), "data");

let placeIdOf: (name: string) => number | null = () => null;
try {
  const byName = new Map(loadPlaces().map((p) => [p.name, p.id]));
  placeIdOf = (name) => byName.get(name) ?? null;
} catch {
  console.log("没读到 campus/places.json，地点 id 留空（不影响匹配，只影响步行时间展示）");
}

const seed = buildSeed(new Date(), { placeIdOf });
replaceAll(seed);

console.log(`种子数据已写入 ${dir}`);
console.log(`  信息卡 ${listProfiles().length} 张，条目 ${listItems().length} 条，对接记录 ${listInterests().length} 条`);
console.log("下一步：pnpm dev 打开 /match，或 pnpm renhe:demo 看一遍闭环");
