/**
 * 把地图上学生/我们自己标的点（campus/annotations.json，运行时文件）导出成
 * 可提交的 `campus/annotations.export.yaml`（pois.yaml 的 schema）。
 *
 * 运行时标注不进 git：它是演示期间随时可改可删的数据。要留下来的，
 * 跑这个脚本导出，人工看一眼再合并进 campus/pois.yaml，然后 pnpm campus:build。
 *
 * 用法：pnpm annotations:export
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dump } from "js-yaml";
import type { Annotation } from "../src/map/annotate/schema";
import type { PoiCategory } from "../src/map/category";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "campus/annotations.json");
const OUT = join(root, "campus/annotations.export.yaml");

/** 标注类别（中文）→ POI 类别（代码里的枚举） */
const CATEGORY_MAP: Record<string, PoiCategory> = {
  充电桩: "charging",
  车棚: "parking",
  快递点: "parcel",
  食堂窗口: "canteen",
  楼栋入口: "entrance",
  校车站点: "other",
  打印店: "print",
  超市: "shop",
  无障碍通道: "other",
  自习室: "other",
};

type PoiEntry = {
  name: string;
  category: PoiCategory;
  coords?: [number, number];
  note?: string;
  source: string;
};

function main(): void {
  if (!existsSync(SRC)) {
    console.log("annotations:export —— campus/annotations.json 还不存在，没有可导出的标注");
    return;
  }
  const all = JSON.parse(readFileSync(SRC, "utf8")) as Annotation[];
  const exported: PoiEntry[] = [];
  const skipped: string[] = [];

  for (const a of all) {
    if (a.target.kind !== "point") {
      skipped.push(`${a.name}（目标是 ${a.target.kind}，导出脚本只处理点）`);
      continue;
    }
    const category = CATEGORY_MAP[a.category] ?? "other";
    const attrs = Object.entries(a.attrs ?? {})
      .map(([k, v]) => `${k}=${String(v)}`)
      .join("、");
    const note = [
      `用户标注：${a.category}`,
      attrs ? `属性 ${attrs}` : "",
      `标注人 ${a.author}，确认 ${a.confirmations} 次`,
      a.note ?? "",
      "位置来自地图上点选，待实地核实",
    ]
      .filter(Boolean)
      .join("；");

    exported.push({
      name: a.name,
      category,
      coords: [Number(a.target.lng.toFixed(6)), Number(a.target.lat.toFixed(6))],
      note,
      source: `地图标注（${a.createdAt.slice(0, 10)}）`,
    });
  }

  const header = `# 从 campus/annotations.json 导出的标注（${new Date().toISOString().slice(0, 10)}）
#
# 这些是运行时标注（演示期间随时可改可删，不进 git）。要保留的条目：
#   1. 人工看一遍名字、类别、位置；
#   2. 合并进 campus/pois.yaml 的 pois 列表；
#   3. pnpm campus:build 重建，确认地点数增加。
#
# category 取值见 src/map/category.ts 的 POI_CATEGORIES。
`;
  writeFileSync(OUT, header + dump({ pois: exported }, { lineWidth: 100 }), "utf8");
  console.log(`annotations:export —— 导出 ${exported.length} 条到 campus/annotations.export.yaml`);
  if (skipped.length) {
    console.log(`跳过 ${skipped.length} 条：`);
    for (const s of skipped) console.log(`  - ${s}`);
  }
}

main();
