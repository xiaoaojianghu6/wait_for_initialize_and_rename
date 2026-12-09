// 把 campus/bus-routes.yaml 的站点连成线：相邻两站用步行路网算一遍，避免直线穿楼。
// 输出 campus/bus-routes.json（GeoJSON FeatureCollection，含线路折线与站点）。
// 站名与实地有多处对不上，这里只画示意线路，不当导航用。
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";
import { buildAdjacency, route, type Graph } from "../src/map/graph/route";
import { colors } from "../src/styles/tokens";

type Stop = { name: string; coords: [number, number] };
type Line = { id: string; name: string; color: keyof typeof colors; stops: Stop[] };

const root = process.cwd();
const graph = JSON.parse(readFileSync(join(root, "campus/graph.json"), "utf8")) as Graph;
const adj = buildAdjacency(graph);
const cfg = yaml.load(readFileSync(join(root, "campus/bus-routes.yaml"), "utf8")) as { lines: Line[] };

const features: unknown[] = [];
const stops: unknown[] = [];
let stitched = 0;
let fallback = 0;

for (const line of cfg.lines) {
  const coords: [number, number][] = [];
  for (let i = 0; i < line.stops.length; i++) {
    const stop = line.stops[i];
    stops.push({
      type: "Feature",
      properties: { line: line.id, name: stop.name },
      geometry: { type: "Point", coordinates: stop.coords },
    });
    if (i === 0) {
      coords.push(stop.coords);
      continue;
    }
    const from = line.stops[i - 1].coords;
    const r = route(graph, adj, from, stop.coords, "walk");
    if (r && r.coords.length > 1) {
      coords.push(...r.coords.slice(1));
      stitched += 1;
    } else {
      coords.push(stop.coords);
      fallback += 1;
    }
  }
  features.push({
    type: "Feature",
    properties: {
      id: line.id,
      name: line.name,
      color: colors[line.color],
      stops: line.stops.map((s) => s.name).join(" · "),
    },
    geometry: { type: "LineString", coordinates: coords },
  });
}

features.push(...(stops as unknown[]));

const out = {
  type: "FeatureCollection" as const,
  generatedFrom: "campus/bus-routes.yaml",
  features,
};
writeFileSync(join(root, "campus/bus-routes.json"), `${JSON.stringify(out)}\n`);
console.log(
  `校车线路 ${cfg.lines.length} 条，沿路网连成 ${stitched} 段（直线兜底 ${fallback} 段），站点 ${stops.length} 个`,
);
