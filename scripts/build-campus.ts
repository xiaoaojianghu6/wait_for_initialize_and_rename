/**
 * 把 OSM 原始 XML 转成前端能直接用的两份 JSON。
 *
 *   campus/graph.json   路网图：nodes[[lng,lat]] + edges[[a,b,米,flags]]
 *   campus/places.json  地点：建筑与 POI，含名称与坐标
 *
 * 用法：pnpm campus:build [osm 文件路径]
 * 不给路径时从 OSM 官方 API 拉华科范围（Overpass 镜像 2026-12-07 实测全部不可用）。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "campus");

// 华科主校区。下载用更大的框避免边界截断，统计时再按这个框过滤。
const CAMPUS = { latMin: 30.505, lonMin: 114.405, latMax: 30.532, lonMax: 114.44 };
const FETCH_BOX = { latMin: 30.5, lonMin: 114.395, latMax: 30.53, lonMax: 114.44 };

// 步行可走的类型。纯 footway 网络碎片化严重（最大分量只占 15-20%），
// 必须靠 service / residential 这些车行道把网络串起来。
const WALKABLE = new Set([
  "footway", "path", "steps", "pedestrian", "service",
  "residential", "unclassified", "living_street", "track", "cycleway",
]);
// 台阶：步行能走，骑行和无障碍不通
const STEPS = new Set(["steps"]);

const EARTH_R = 6371000;

function haversine(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(s));
}

function inCampus(lat: number, lon: number): boolean {
  return (
    lat >= CAMPUS.latMin && lat <= CAMPUS.latMax &&
    lon >= CAMPUS.lonMin && lon <= CAMPUS.lonMax
  );
}

async function fetchOsm(): Promise<string> {
  const url =
    "https://api.openstreetmap.org/api/0.6/map" +
    `?bbox=${FETCH_BOX.lonMin},${FETCH_BOX.latMin},${FETCH_BOX.lonMax},${FETCH_BOX.latMax}`;
  console.log(`拉取 ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OSM API 返回 ${res.status}`);
  const text = await res.text();
  const path = join(outDir, "osm.xml");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path, text);
  return path;
}

type Way = { refs: string[]; tags: Record<string, string> };

function attr(s: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(s)?.[1];
}

function parse(xml: string) {
  const nodes = new Map<string, [number, number]>();
  const nodeTags = new Map<string, Record<string, string>>();
  const ways: Way[] = [];

  // 逐个标签扫，不建 DOM：文件 7 MB，DOM 树占内存且慢。
  // 注意开标签必须排除自闭合：否则 <node .../> 会被当成有 body 的节点，
  // 然后 [\s\S]*? 一路吞到下一个 </node>，把中间几千个节点全吃掉。
  const withBody = /<node\b([^>]*[^/>])>([\s\S]*?)<\/node>/g;
  const selfClosing = /<node\b([^>]*?)\/>/g;

  const addNode = (attrs: string, body?: string) => {
    const id = attr(attrs, "id");
    const lat = Number(attr(attrs, "lat"));
    const lon = Number(attr(attrs, "lon"));
    if (!id || Number.isNaN(lat) || Number.isNaN(lon)) return;
    nodes.set(id, [lon, lat]);
    if (body) {
      const tags: Record<string, string> = {};
      for (const t of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"/g)) tags[t[1]] = t[2];
      if (Object.keys(tags).length) nodeTags.set(id, tags);
    }
  };

  for (let m = withBody.exec(xml); m; m = withBody.exec(xml)) addNode(m[1], m[2]);
  for (let m = selfClosing.exec(xml); m; m = selfClosing.exec(xml)) addNode(m[1]);

  const wayRe = /<way\b([^>]*)>([\s\S]*?)<\/way>/g;
  for (let m = wayRe.exec(xml); m; m = wayRe.exec(xml)) {
    const body = m[2];
    const refs = [...body.matchAll(/<nd ref="(\d+)"/g)].map((r) => r[1]);
    const tags: Record<string, string> = {};
    for (const t of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"/g)) tags[t[1]] = t[2];
    ways.push({ refs, tags });
  }

  return { nodes, nodeTags, ways };
}

async function main() {
  const arg = process.argv[2];
  const path = arg ?? (await fetchOsm());
  if (!existsSync(path)) throw new Error(`找不到 ${path}`);
  console.log(`读取 ${path}`);

  const { nodes, nodeTags, ways } = parse(readFileSync(path, "utf8"));
  console.log(`解析：节点 ${nodes.size}，way ${ways.length}`);

  const inside = new Set<string>();
  for (const [id, [lon, lat]] of nodes) if (inCampus(lat, lon)) inside.add(id);

  // ---- 路网图 ----
  const idx = new Map<string, number>();
  const graphNodes: [number, number][] = [];
  const edges: [number, number, number, number][] = [];

  const nodeIndex = (id: string): number => {
    let i = idx.get(id);
    if (i === undefined) {
      i = graphNodes.length;
      idx.set(id, i);
      graphNodes.push(nodes.get(id)!);
    }
    return i;
  };

  let keptWays = 0;
  for (const w of ways) {
    const hw = w.tags.highway;
    if (!hw || !WALKABLE.has(hw)) continue;
    // 宽松规则：任一节点在范围内就保留。严格规则会砍掉跨边界的路，
    // 人为制造孤岛（实测连通性从 93.9% 掉到 69.1%）。
    if (!w.refs.some((r) => inside.has(r))) continue;
    keptWays++;
    const flags = STEPS.has(hw) ? 1 : 0;
    for (let i = 0; i + 1 < w.refs.length; i++) {
      const a = w.refs[i], b = w.refs[i + 1];
      if (!nodes.has(a) || !nodes.has(b)) continue;
      const ia = nodeIndex(a), ib = nodeIndex(b);
      if (ia === ib) continue;
      edges.push([ia, ib, Math.round(haversine(nodes.get(a)!, nodes.get(b)!)), flags]);
    }
  }

  // ---- 连通性 ----
  const parent = graphNodes.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  for (const [a, b] of edges) {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }
  const sizes = new Map<number, number>();
  for (let i = 0; i < graphNodes.length; i++) {
    const r = find(i);
    sizes.set(r, (sizes.get(r) ?? 0) + 1);
  }
  const largest = Math.max(...sizes.values());
  const mainRoot = [...sizes.entries()].find(([, n]) => n === largest)![0];
  const mainPct = (largest / graphNodes.length) * 100;

  // ---- 地点 ----
  type Place = { id: number; name: string; kind: string; lng: number; lat: number };
  const places: Place[] = [];
  const seen = new Set<string>();
  const addPlace = (name: string, kind: string, lng: number, lat: number) => {
    const key = `${name}|${lng.toFixed(4)}|${lat.toFixed(4)}`;
    if (seen.has(key) || !inCampus(lat, lng)) return;
    seen.add(key);
    places.push({ id: places.length, name, kind, lng, lat });
  };

  for (const [id, tags] of nodeTags) {
    if (!tags.name || !inside.has(id)) continue;
    const [lon, lat] = nodes.get(id)!;
    addPlace(tags.name, tags.amenity ?? "poi", lon, lat);
  }
  for (const w of ways) {
    if (!w.tags.name || !w.tags.building) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
    if (!pts.length) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    addPlace(w.tags.name, "building", lon, lat);
  }
  for (const w of ways) {
    if (!w.tags.name || w.tags.building || !w.tags.highway) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
    if (!pts.length) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    addPlace(w.tags.name, "road", lon, lat);
  }

  // ---- 写盘 ----
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, "graph.json"),
    JSON.stringify({
      bbox: [CAMPUS.lonMin, CAMPUS.latMin, CAMPUS.lonMax, CAMPUS.latMax],
      mainRoot,
      nodes: graphNodes.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]),
      edges,
    }),
  );
  writeFileSync(join(outDir, "places.json"), JSON.stringify(places));

  const kinds = new Map<string, number>();
  for (const p of places) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);

  console.log(`\n路网：${keptWays} 条 way → ${graphNodes.length} 节点，${edges.length} 边`);
  console.log(`连通分量 ${sizes.size} 个，主分量 ${largest}/${graphNodes.length} = ${mainPct.toFixed(1)}%`);
  console.log(`地点 ${places.length} 个：`);
  for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.log(`  ${k.padEnd(16)} ${n}`);
  }
  console.log(`\n写入 campus/graph.json 与 campus/places.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
