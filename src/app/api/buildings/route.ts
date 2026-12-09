import { jsonResponse } from "@/core/http";
import { readCampusJson } from "@/core/campus-data";

type Feature = {
  type: string;
  properties: Record<string, unknown>;
  geometry: unknown;
};

/**
 * 校园建筑轮廓，OSM 原始多边形。自己渲染，不用通用底图综合过的灰块。
 *
 * 属性里带上 tags / note / groupName / labelOwner：开发者模式的表单模式和建筑页要按
 * 「所属单位、备注、群组」筛选与回填，没有这些字段就只能显示空。
 */
export async function GET() {
  const geojson = readCampusJson("buildings.json") as { features?: Feature[] };
  const features = (geojson.features ?? []).map((f) => {
    const p = f.properties ?? {};
    const out: Record<string, unknown> = {
      id: p.id,
      name: p.name,
      kind: p.kind,
      area: p.area,
      category: p.category,
      labelTier: p.labelTier,
      priority: p.priority,
    };
    if (p.tags) out.tags = p.tags;
    if (p.note) out.note = p.note;
    if (p.groupName) out.groupName = p.groupName;
    if (p.labelName) out.labelName = p.labelName;
    if (p.labelOwner) out.labelOwner = true;
    return { ...f, properties: out };
  });
  return jsonResponse({ ...geojson, features });
}
