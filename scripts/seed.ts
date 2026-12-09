/**
 * pnpm seed —— 把演示需要的数据准备到能跑的状态：校园数据 + 人和层的演示条目。
 *
 * 人和的 data/ 进 .gitignore（里面有联系方式，不进仓库），所以换一个 checkout
 * 之后必须重新种一遍，否则 /match 是空的——这一步就替你做。
 *
 * 数据源优先级：campus/osm.xml.gz（仓库自带离线快照）→ campus/osm.xml → 联网拉取。
 * 有快照时全程离线，不需要 Overpass（2026-12-07 实测镜像全挂）。
 * 产出 campus/{graph,places,buildings,boundary}.json，并核对关键数字。
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const gz = join(root, "campus/osm.xml.gz");
const plain = join(root, "campus/osm.xml");
console.log(existsSync(gz) || existsSync(plain)
  ? "seed: 用仓库自带的 OSM 离线快照，不联网"
  : "seed: 没有离线快照，将联网拉取 OSM（可能较慢）");

execFileSync("pnpm", ["tokens:gen"], { cwd: root, stdio: "inherit" });
execFileSync("pnpm", ["campus:build"], { cwd: root, stdio: "inherit" });
execFileSync("pnpm", ["bus:build"], { cwd: root, stdio: "inherit" });

// 核对产出：缺文件或数字明显不对就报错，别让 demo 带着坏数据起跑
const need = ["graph.json", "places.json", "buildings.json", "boundary.json", "group-labels.json", "bus-routes.json"];
for (const f of need) {
  if (!existsSync(join(root, "campus", f))) {
    console.error(`seed: 缺少 campus/${f}`);
    process.exit(1);
  }
}
const places = JSON.parse(
  (await import("node:fs")).readFileSync(join(root, "campus/places.json"), "utf8"),
) as { name: string; category?: string; source?: string }[];
const buildings = JSON.parse(
  (await import("node:fs")).readFileSync(join(root, "campus/buildings.json"), "utf8"),
) as { features: { properties: { name?: string } }[] };
const named = buildings.features.filter((f) => f.properties.name).length;
const curated = places.filter((p) => p.source && p.source !== "osm").length;
console.log(`\nseed: 完成。建筑 ${buildings.features.length} 栋（有名 ${named}），地点 ${places.length} 个，自建 POI ${curated} 条。`);
if (named < 300 || places.length < 500) {
  console.error("seed: 数字明显偏少，数据可能没构建全，检查上面的构建日志");
  process.exit(1);
}

// 人和层的演示条目：data/ 不进仓库，新 checkout 里是空的，必须种
execFileSync("pnpm", ["renhe:seed"], { cwd: root, stdio: "inherit" });
