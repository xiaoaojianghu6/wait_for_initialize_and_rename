import { jsonResponse } from "@/core/http";
import { readCampusJson } from "@/core/campus-data";

/**
 * 群组重心标签：一片建筑共用一个名字（比如整个「东二区」）时，
 * 名字画在这片楼的几何中心，不挂在任何一栋楼上。由 campus:build 生成。
 */
export async function GET() {
  return jsonResponse(readCampusJson("group-labels.json"));
}
