/**
 * 把 OSM 原始 XML 转成前端能直接用的几份 JSON。
 *
 *   campus/graph.json      路网图：nodes[[lng,lat]] + edges[[a,b,米,flags,campus]]
 *   campus/places.json     地点：建筑与 POI，含名称与坐标
 *   campus/buildings.json  建筑轮廓多边形
 *   campus/boundary.json   校园边界多边形（relation 10717498）
 *
 * 用法：pnpm campus:build [osm 文件路径]
 * 不给路径时从 OSM 官方 API 拉华科范围（Overpass 镜像 2026-12-07 实测全部不可用）。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "js-yaml";
import { CATEGORIES, categorize, poiFromTags, type Category } from "../src/map/category";
import {
  LABEL_MIN_ZOOM,
  parseLabelsConfig,
  tierForBuilding,
  priorityFor,
  ringAreaM2,
} from "../src/map/labels";
import { deleteScope } from "../src/map/dev/edits";
import { POI_LABELS } from "../src/map/category";
import polygonClipping from "polygon-clipping";
import { cutRegion, subtractRegion, ringArea, type CutSegment, type LngLat } from "../src/map/dev/cut";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "campus");

// 下载用的框，比校园大，避免边界处的数据被截断。真正的过滤靠边界多边形。
const FETCH_BOX = { latMin: 30.5, lonMin: 114.39, latMax: 30.535, lonMax: 114.445 };
// 校园边界 relation（amenity=university）。矩形框会切掉边缘建筑，
// 边缘位置也没法放大居中看，所以用真实多边形。
const BOUNDARY_RELATION = "10717498";

/**
 * 镜头硬边界比校园外扩这么多度。
 *
 * 校园是横向的、手机是竖的，按整个校园适配会把校园挤在半屏。
 * 而且边缘的建筑需要能拖到屏幕中央才看得清，所以余量给足——
 * 遮罩负责不显示校外内容，镜头边界只管别拖到天边去。
 */
const CAMERA_MARGIN = 0.02;

// 步行可走的类型。纯 footway 网络碎片化严重（最大分量只占 15-20%），
// 必须靠 service / residential 这些车行道把网络串起来。
const WALKABLE = new Set([
  "footway", "path", "steps", "pedestrian", "service",
  "residential", "unclassified", "living_street", "track", "cycleway",
]);

/**
 * 通行方式。电动车近 1 万辆的校园，步行和骑行必须分开算：
 * 台阶（steps）步行能走、骑行过不去，绕路时间差很多。
 *   0 = 只能步行：footway / path / steps / pedestrian
 *   1 = 骑行可走：cycleway / service / residential / unclassified / living_street / track
 */
const MODE_FOOT = 0;
const MODE_RIDE = 1;
const RIDEABLE = new Set([
  "cycleway", "service", "residential", "unclassified", "living_street", "track",
]);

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

/** 边界拉不到时的兜底矩形。正常情况下用不到。 */
const CAMPUS = { latMin: 30.508, lonMin: 114.395, latMax: 30.532, lonMax: 114.432 };

function inCampus(lat: number, lon: number): boolean {
  return boundary.length > 0
    ? inPolygon([lon, lat], boundary)
    : lat >= CAMPUS.latMin && lat <= CAMPUS.latMax && lon >= CAMPUS.lonMin && lon <= CAMPUS.lonMax;
}

/** 射线法判断点是否在多边形内 */
function inPolygon(p: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** 校园边界外环。拉不到时为空数组，调用方退回矩形框。 */
let boundary: [number, number][] = [];

async function loadBoundary(): Promise<void> {
  const cache = join(outDir, "boundary-relation.xml");
  if (!existsSync(cache)) {
    const url = `https://api.openstreetmap.org/api/0.6/relation/${BOUNDARY_RELATION}/full`;
    console.log(`拉取校园边界 ${url}`);
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`边界拉取失败（${res.status}），退回矩形框过滤`);
      return;
    }
    mkdirSync(outDir, { recursive: true });
    writeFileSync(cache, await res.text());
  }

  const xml = readFileSync(cache, "utf8");
  const nodes = new Map<string, [number, number]>();
  for (const m of xml.matchAll(/<node\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], "id");
    const lat = Number(attr(m[1], "lat"));
    const lon = Number(attr(m[1], "lon"));
    if (id && !Number.isNaN(lat) && !Number.isNaN(lon)) nodes.set(id, [lon, lat]);
  }

  // 取出 outer 成员的 way 序列，拼接成闭合环
  const wayRefs = new Map<string, string[]>();
  for (const m of xml.matchAll(/<way\b([^>]*)>([\s\S]*?)<\/way>/g)) {
    const id = attr(m[1], "id");
    if (!id) continue;
    wayRefs.set(id, [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((r) => r[1]));
  }

  const members: string[] = [];
  for (const m of xml.matchAll(/<member\b([^>]*?)\/?>/g)) {
    const role = attr(m[1], "role") ?? "";
    const ref = attr(m[1], "ref");
    if (ref && attr(m[1], "type") === "way" && role !== "inner") members.push(ref);
  }

  const segments = members.map((id) => wayRefs.get(id)).filter(Boolean) as string[][];
  const ring: string[] = [];
  const pool = [...segments];
  if (pool.length) {
    ring.push(...pool.shift()!);
    let joined = true;
    while (joined && pool.length) {
      joined = false;
      const tail = ring[ring.length - 1];
      for (let i = 0; i < pool.length; i++) {
        const seg = pool[i];
        if (seg[0] === tail) {
          ring.push(...seg.slice(1));
          pool.splice(i, 1);
          joined = true;
          break;
        }
        if (seg[seg.length - 1] === tail) {
          ring.push(...[...seg].reverse().slice(1));
          pool.splice(i, 1);
          joined = true;
          break;
        }
      }
    }
  }

  boundary = ring.map((id) => nodes.get(id)).filter(Boolean) as [number, number][];
  if (boundary.length < 4) {
    console.warn("边界环拼接失败，退回矩形框过滤");
    boundary = [];
    return;
  }

  // 裁掉北边凸出去的一块：喻家湖。
  //
  // OSM 的 relation 10717498 把校园北侧的喻家湖也包进来了，湖在校外。
  // 用户 2026-12-08 裁决：沿华中科技大学附属中学食堂上面那条近乎水平的线
  // （约 lat 30.5226）整段裁平，线以上全部去掉。
  //
  // 做法是保留线上及以下的节点，线的两端自然连成一条直线——不重新算交点，
  // 因为那条线本身就是边界上的一段水平边。
  const CUT_LAT = 30.5226;
  const before = boundary.length;
  const kept: [number, number][] = [];
  for (let i = 0; i < boundary.length; i++) {
    const p = boundary[i];
    if (p[1] > CUT_LAT) continue;
    // 被裁掉的节点和下一个保留节点之间补一个同纬度的点，让边界沿直线走
    const prev = boundary[(i - 1 + boundary.length) % boundary.length];
    if (prev[1] > CUT_LAT) kept.push([p[0], CUT_LAT]);
    kept.push(p);
  }
  // 环的首尾如果都在线上方，补上收尾点
  if (kept.length && kept[0][1] !== kept[kept.length - 1][1]) {
    kept.push([kept[0][0], Math.min(kept[0][1], CUT_LAT)]);
  }
  boundary = kept;
  console.log(`边界裁切：${before} → ${boundary.length} 节点（去掉 lat > ${CUT_LAT} 的喻家湖）`);

  // 开发者模式画的裁切线：campus/cuts.json 里每条线段都会把「线以上、两点经度之间」
  // 从边界里减掉。这样湖面/多余地块由人在地图上点两个点决定，不靠猜坐标。
  applyDevCuts();
}

/** 有裁切线时才裁建筑：没有裁切线时构建结果与历史数据完全一致。 */
let devCutActive = false;

function applyDevCuts(): void {
  const path = join(outDir, "cuts.json");
  if (!existsSync(path)) return;
  let segments: CutSegment[] = [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { segments?: CutSegment[] };
    segments = Array.isArray(parsed.segments) ? parsed.segments : [];
  } catch (err) {
    console.warn(`cuts.json 解析失败，跳过裁切线：${(err as Error).message}`);
    return;
  }
  if (segments.length) devCutActive = true;
  for (const seg of segments) {
    if (!Array.isArray(seg.from) || !Array.isArray(seg.to) || seg.from.length !== 2 || seg.to.length !== 2) {
      console.warn("裁切线格式不对，跳过一条");
      continue;
    }
    try {
      const region = cutRegion(seg.from as LngLat, seg.to as LngLat);
      const parts = subtractRegion([...boundary, boundary[0]] as LngLat[], region);
      if (!parts.length) {
        console.warn("裁切线把边界裁没了，跳过");
        continue;
      }
      const sorted = [...parts].sort((a, b) => ringArea(b) - ringArea(a));
      const kept = sorted[0];
      boundary = kept.slice(0, -1) as [number, number][];
      console.log(`裁切线 [${seg.from}]→[${seg.to}]：边界 ${boundary.length} 节点`);
      // 切下来的零碎块会一起消失，必须说清楚切掉了哪一块，不能悄悄丢
      const keptArea = ringArea(kept);
      for (const dropped of sorted.slice(1)) {
        const xs = dropped.map((p) => p[0]);
        const ys = dropped.map((p) => p[1]);
        const share = (ringArea(dropped) / keptArea) * 100;
        console.warn(
          `  连带切掉一块：经度 ${Math.min(...xs).toFixed(5)}~${Math.max(...xs).toFixed(5)}、` +
            `纬度 ${Math.min(...ys).toFixed(5)}~${Math.max(...ys).toFixed(5)}（占 ${share.toFixed(1)}%）` +
            (share > 5 ? "——超过 5%，确认这里没有要保留的地物" : ""),
        );
      }
    } catch (err) {
      console.warn(`裁切线处理失败，跳过：${(err as Error).message}`);
    }
  }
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

type Way = { id: string; refs: string[]; tags: Record<string, string> };
type Relation = { id: string; members: { type: string; ref: string; role: string }[]; tags: Record<string, string> };

function attr(s: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(s)?.[1];
}

function parse(xml: string) {
  const nodes = new Map<string, [number, number]>();
  const nodeTags = new Map<string, Record<string, string>>();
  const ways: Way[] = [];
  const relations: Relation[] = [];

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
    ways.push({ id: attr(m[1], "id") ?? "", refs, tags });
  }

  // 大型建筑常是 multipolygon relation（西十二楼、新光电信息大楼、逸夫图书馆都是）。
  // 只处理 way 会把这些整个丢掉。
  const relRe = /<relation\b([^>]*)>([\s\S]*?)<\/relation>/g;
  for (let m = relRe.exec(xml); m; m = relRe.exec(xml)) {
    const body = m[2];
    const members = [...body.matchAll(/<member\b([^>]*?)\/?>/g)].map((mm) => ({
      type: attr(mm[1], "type") ?? "",
      ref: attr(mm[1], "ref") ?? "",
      role: attr(mm[1], "role") ?? "",
    }));
    const tags: Record<string, string> = {};
    for (const t of body.matchAll(/<tag k="([^"]*)" v="([^"]*)"/g)) tags[t[1]] = t[2];
    relations.push({ id: attr(m[1], "id") ?? "", members, tags });
  }

  return { nodes, nodeTags, ways, relations };
}

/**
 * 把 relation 的 outer 成员 way 拼成闭合环。
 *
 * 成员 way 首尾相接但顺序不保证，所以反复找「首尾能对上」的下一段接上去，
 * 直到接不动为止。接不成环的返回空数组——宁可丢掉也不要半个多边形。
 */
function stitchRings(
  members: { ref: string; role: string }[],
  wayRefs: Map<string, string[]>,
): string[][] {
  const pool = members
    .filter((m) => m.role !== "inner")
    .map((m) => wayRefs.get(m.ref))
    .filter((r): r is string[] => Boolean(r));
  const rings: string[][] = [];

  while (pool.length) {
    const ring = [...pool.shift()!];
    let joined = true;
    while (joined && pool.length) {
      joined = false;
      const tail = ring[ring.length - 1];
      for (let i = 0; i < pool.length; i++) {
        const seg = pool[i];
        if (seg[0] === tail) {
          ring.push(...seg.slice(1));
          pool.splice(i, 1);
          joined = true;
          break;
        }
        if (seg[seg.length - 1] === tail) {
          ring.push(...[...seg].reverse().slice(1));
          pool.splice(i, 1);
          joined = true;
          break;
        }
      }
    }
    if (ring.length >= 4 && ring[0] === ring[ring.length - 1]) rings.push(ring);
  }
  return rings;
}

async function main() {
  await loadBoundary();
  const arg = process.argv[2];
  // 不给路径时优先用仓库里的离线快照，重跑构建不依赖联网，也不怕 /tmp 被清。
  const gz = join(outDir, "osm.xml.gz");
  const plain = join(outDir, "osm.xml");
  const tmp = "/tmp/hust.osm";
  let path: string;
  let xml: string;
  if (arg) {
    path = arg;
    if (!existsSync(path)) throw new Error(`找不到 ${path}`);
    xml = path.endsWith(".gz") ? gunzipSync(readFileSync(path)).toString("utf8") : readFileSync(path, "utf8");
  } else if (existsSync(gz)) {
    path = gz;
    xml = gunzipSync(readFileSync(gz)).toString("utf8");
  } else if (existsSync(plain)) {
    path = plain;
    xml = readFileSync(plain, "utf8");
  } else if (existsSync(tmp)) {
    path = tmp;
    xml = readFileSync(tmp, "utf8");
  } else {
    path = await fetchOsm();
    xml = readFileSync(path, "utf8");
  }
  console.log(`读取 ${path}`);

  const { nodes, nodeTags, ways, relations } = parse(xml);
  console.log(`解析：节点 ${nodes.size}，way ${ways.length}`);

  const inside = new Set<string>();
  for (const [id, [lon, lat]] of nodes) if (inCampus(lat, lon)) inside.add(id);

  // ---- 路网图 ----
  const idx = new Map<string, number>();
  const graphNodes: [number, number][] = [];
  const edges: [number, number, number, number, number][] = [];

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
    // 但路由需要这些连接，显示不需要——所以保留在图里，另打标记。
    if (!w.refs.some((r) => inside.has(r))) continue;
    keptWays++;
    const mode = RIDEABLE.has(hw) ? MODE_RIDE : MODE_FOOT;
    for (let i = 0; i + 1 < w.refs.length; i++) {
      const a = w.refs[i], b = w.refs[i + 1];
      if (!nodes.has(a) || !nodes.has(b)) continue;
      const ia = nodeIndex(a), ib = nodeIndex(b);
      if (ia === ib) continue;
      // campus=1 表示两端都在校园范围内，画图层时只画这些
      const campus = inside.has(a) && inside.has(b) ? 1 : 0;
      edges.push([ia, ib, Math.round(haversine(nodes.get(a)!, nodes.get(b)!)), mode, campus]);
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
  type Place = {
    id: number;
    name: string;
    kind: string;
    lng: number;
    lat: number;
    category?: string;
    source?: string;
    aliases?: string[];
    note?: string;
    /** 这个点和某栋楼是同一个东西（同 id 或同名），地图上不再多画一个点 */
    dupOfBuilding?: string;
  };
  const places: Place[] = [];
  const seen = new Set<string>();
  const addPlace = (
    name: string,
    kind: string,
    lng: number,
    lat: number,
    extra?: { category?: string; source?: string; aliases?: string[]; note?: string },
  ) => {
    const key = `${name}|${lng.toFixed(4)}|${lat.toFixed(4)}`;
    if (seen.has(key) || !inCampus(lat, lng)) return;
    seen.add(key);
    places.push({ id: places.length, name, kind, lng, lat, ...extra });
  };

  for (const [id, tags] of nodeTags) {
    if (!tags.name || !inside.has(id)) continue;
    const [lon, lat] = nodes.get(id)!;
    const poi = poiFromTags(tags);
    addPlace(tags.name, tags.amenity ?? tags.leisure ?? "poi", lon, lat, {
      category: poi?.category ?? categorize(tags.name, tags.amenity ?? tags.leisure ?? "poi", "structure"),
      source: "osm",
    });
  }
  // 所有有名字的 way 都收。之前分三段只收 building / highway，
  // 把东校区图书馆（amenity=library）、主校区医院、中心操场这类全漏了。
  for (const w of ways) {
    if (!w.tags.name) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
    if (!pts.length) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const kind = w.tags.building
      ? "building"
      : (w.tags.amenity ?? w.tags.leisure ?? w.tags.landuse ?? w.tags.tourism ?? "road");
    const poi = poiFromTags(w.tags);
    addPlace(w.tags.name, kind, lon, lat, {
      category: poi?.category ?? (w.tags.highway ? undefined : categorize(w.tags.name, kind, w.tags.building ? "building" : "structure")),
      source: "osm",
    });
  }

  // ---- 建筑与区域轮廓 ----
  // 通用底图把校园建筑综合成灰块、楼名不渲染。自己拿 OSM 原始轮廓画，
  // 建筑就是矢量的，能点、能高亮、能标名字。
  //
  // 只收 building 标签会漏掉一大片：东校区图书馆标的是 amenity=library、
  // 主校区医院是 amenity=hospital、中心操场是 leisure=sports_centre，
  // 都没有 building 标签，但它们明明是实体。
  //
  // 但也不是什么面都收：forest 是山、park 是绿地、pitch 是球场，
  // 72 万平方米的"建筑"渲染出来是笑话。所以分三类：
  //   building  有 building 标签 —— 真正的楼
  //   structure 有设施标签的实体 —— 图书馆、医院、体育馆
  //   ground    球场、广场这类铺装地面
  // 植被（forest / park / wood）一律不收。
  type AreaKind = "building" | "structure" | "ground";
  type Building = {
    type: "Feature";
    properties: {
      id: string;
      name: string | null;
      kind: string;
      area: AreaKind;
      category: string;
      tags?: Record<string, string>;
      note?: string;
      source?: string;
    };
    geometry: { type: "Polygon"; coordinates: [number, number][][] };
  };
  const VEGETATION = new Set(["forest", "park", "wood", "scrub", "grass", "meadow"]);
  const STRUCTURE_TAGS = new Set([
    "library", "hospital", "school", "university", "college", "post_office",
    "community_centre", "sports_centre", "place_of_worship", "theatre", "cinema",
  ]);
  /** 铺装地面：球场、跑道、广场。渲染出来但不是楼 */
  const GROUND_TAGS = new Set(["pitch", "track", "playground", "stadium", "pitch"]);
  const buildings: Building[] = [];
  let clippedBuildings = 0;

  const addArea = (
    pts: [number, number][],
    name: string | null,
    kind: string,
    area: AreaKind,
    id: string,
  ) => {
    if (pts.length < 4) return;
    // 用质心判定，不能用「任一节点在校内」。
    //
    // 任一节点的话，紧贴边界的东西会被收进来——中国地质大学就在西边界外侧，
    // 它的建筑有节点落在边界内，结果地大的楼和楼名全被画进我们的地图。
    // 质心判定既排除了校外的东西，又不会像「全部节点在校内」那样把
    // 跨边界的校内建筑整条丢掉（紫菘学生公寓就是这么没的）。
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    if (!inCampus(cy, cx)) return;
    // 建筑图层画在遮罩之上：任何伸出最终边界的多边形都要裁回校内，
    // 否则会把校外/湖面盖出来（全校大地块 relation/10717498 就是这种情况）。
    let ring = pts;
    if (devCutActive && pts.some(([x, y]) => !inCampus(y, x))) {
      const clipped = clipToBoundary(pts);
      if (!clipped) return;
      ring = clipped;
      clippedBuildings++;
    }
    buildings.push({
      type: "Feature",
      properties: { id, name, kind, area, category: categorize(name, kind, area) },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  };

  /** 与最终边界求交，取最大的一块；返回 null 表示求交后什么都不剩。 */
  const clipToBoundary = (pts: [number, number][]): [number, number][] | null => {
    const res = polygonClipping.intersection(
      [[...pts] as LngLat[]],
      [[...boundary, boundary[0]] as LngLat[]],
    );
    if (!res.length) return null;
    const biggest = res.reduce((a, b) => (b[0].length > a[0].length ? b : a));
    return biggest[0].map(([lng, lat]) => [lng, lat] as [number, number]);
  };

  const classify = (tags: Record<string, string>): { kind: string; area: AreaKind } | null => {
    if (tags.building) return { kind: tags.building, area: "building" };
    // 按标签「值」判断，不按标签名。同一个值可能挂在 leisure 也可能挂在 landuse
    // 下（pitch 就是），按名字找会漏。
    const value = tags.amenity ?? tags.leisure ?? tags.landuse ?? tags.tourism;
    if (!value) return null;
    if (VEGETATION.has(value)) return null;
    if (STRUCTURE_TAGS.has(value)) return { kind: value, area: "structure" };
    if (GROUND_TAGS.has(value)) return { kind: value, area: "ground" };
    return null;
  };

  for (const w of ways) {
    if (w.tags.highway || w.tags.amenity === "parking") continue;
    const c = classify(w.tags);
    if (!c) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
    addArea(pts, w.tags.name ?? null, c.kind, c.area, `way/${w.id}`);
  }

  // relation 里的 multipolygon 建筑
  const wayRefs = new Map(ways.map((w) => [w.id, w.refs]));
  for (const rel of relations) {
    if (rel.tags.type !== "multipolygon") continue;
    if (rel.tags.amenity === "parking") continue;
    const c = classify(rel.tags);
    if (!c) continue;
    const rings = stitchRings(rel.members, wayRefs);
    rings.forEach((ring, i) => {
      const pts = ring.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
      // 一个 relation 可能拼出多个环，id 带上环序号才唯一
      addArea(pts, rel.tags.name ?? null, c.kind, c.area, `relation/${rel.id}${rings.length > 1 ? `/${i}` : ""}`);
    });
  }

  // ---- 合并人工标注 ----
  // campus/annotations.yaml 里是公开资料和实地采集来的补充信息：
  // 楼栋编号、学院归属、别名。按 id、name 或 near 匹配到 OSM 建筑上。
  // tags/note/source 一并写进 properties，分类和界面都要用。
  type AnnotationEntry = {
    match: { id?: string; name?: string; near?: [number, number] };
    name: string;
    aliases?: string[];
    tags?: Record<string, string>;
    note?: string;
    source?: string;
    /** 目标已有名字且与本条不同时，默认跳过；force: true 才覆盖 */
    force?: boolean;
  };
  const annotationFile = join(root, "campus/annotations.yaml");
  const annotations: AnnotationEntry[] = existsSync(annotationFile)
    ? ((load(readFileSync(annotationFile, "utf8")) as { annotations?: AnnotationEntry[] })
        .annotations ?? [])
    : [];

  const centroid = (f: Building): [number, number] => {
    const ring = f.geometry.coordinates[0];
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  };

  const unmatched: string[] = [];
  const conflicts: string[] = [];
  const aliasMap = new Map<string, string[]>();
  for (const a of annotations) {
    let hit: Building | undefined;
    if (a.match.id) {
      hit = buildings.find((b) => b.properties.id === a.match.id);
    } else if (a.match.name) {
      hit = buildings.find((b) => b.properties.name === a.match.name);
    } else if (a.match.near) {
      let best = Infinity;
      for (const b of buildings) {
        const [cx, cy] = centroid(b);
        const d = haversine(a.match.near, [cx, cy]);
        if (d < best) {
          best = d;
          hit = b;
        }
      }
      // 超过 80 米说明坐标写错了，别硬套到别的楼上
      if (hit && best > 80) hit = undefined;
    }
    const label = a.match.id ?? a.match.name ?? `near ${a.match.near?.join(",")}`;
    if (!hit) {
      unmatched.push(label);
      continue;
    }
    // 护栏：坐标偏了可能套到别的已命名楼上。已有名字且不同，默认不覆盖。
    if (hit.properties.name && hit.properties.name !== a.name && !a.force) {
      conflicts.push(`${label} → 目标已是「${hit.properties.name}」，跳过（要覆盖加 force: true）`);
      continue;
    }
    hit.properties.name = a.name;
    if (a.tags) {
      hit.properties.tags = { ...hit.properties.tags, ...a.tags };
      hit.properties.category = categorize(a.name, hit.properties.kind, hit.properties.area, hit.properties.tags);
    }
    if (a.note) hit.properties.note = a.note;
    if (a.source) hit.properties.source = a.source;
    if (a.aliases?.length) aliasMap.set(a.name, a.aliases);
  }

  // 标注过的楼重新算一遍 places，名字和别名都进搜索。
  // 早先按 way 顶点平均收过同名地点的，把旧条目换成带标注的版本，
  // 不然别名进不去（addPlace 按名字+坐标去重，旧条目会挡路）。
  for (const f of buildings) {
    if (!f.properties.name) continue;
    const [lon, lat] = centroid(f);
    const key = `${f.properties.name}|${lon.toFixed(4)}|${lat.toFixed(4)}`;
    const old = places.findIndex((p) => `${p.name}|${p.lng.toFixed(4)}|${p.lat.toFixed(4)}` === key);
    const entry = {
      id: old >= 0 ? places[old].id : places.length,
      name: f.properties.name,
      kind: f.properties.kind,
      lng: lon,
      lat: lat,
      category: f.properties.category,
      source: f.properties.source ?? "osm",
      aliases: aliasMap.get(f.properties.name),
      note: f.properties.note,
    };
    if (old >= 0) places[old] = entry;
    else if (inCampus(lat, lon)) { seen.add(key); places.push(entry); }
  }

  // ---- POI 收录 ----
  // OSM 里车棚、入口、校门、超市这类大多没名字，之前的 places 只收有名字的，
  // 全漏了。按标签类别收进来，没名字的给默认名；入口尽量挂到最近楼名上。
  const poiCount = new Map<string, number>();
  const gateSeen = new Map<string, number>();
  const addPoi = (
    tags: Record<string, string>,
    lng: number,
    lat: number,
  ) => {
    const spec = poiFromTags(tags);
    if (!spec || !inCampus(lat, lng)) return;
    let name = tags.name ?? spec.defaultName;
    // 无名入口挂到 40 米内最近的有名建筑，叫「XX楼入口」，否则只是噪声
    if (!tags.name && spec.category === "entrance") {
      let best = 40;
      let near: string | null = null;
      for (const b of buildings) {
        if (!b.properties.name) continue;
        const [cx, cy] = centroid(b);
        const d = haversine([lng, lat], [cx, cy]);
        if (d < best) { best = d; near = b.properties.name; }
      }
      if (!near) return;
      name = `${near}入口`;
    }
    // 无名校门不收录：编号出来的「校门（3）」既没法用也没法记，等实地拿到
    // 真名或开发者模式里改名再加（campus/edits.yaml）。
    if (!tags.name && spec.category === "gate") {
      gateSeen.set("skipped", (gateSeen.get("skipped") ?? 0) + 1);
      return;
    }
    const before = places.length;
    addPlace(name, spec.kind, lng, lat, { category: spec.category, source: "osm" });
    if (places.length > before) {
      poiCount.set(spec.category, (poiCount.get(spec.category) ?? 0) + 1);
    }
  };
  for (const [id, tags] of nodeTags) {
    if (!inside.has(id)) continue;
    const [lon, lat] = nodes.get(id)!;
    addPoi(tags, lon, lat);
  }
  for (const w of ways) {
    // 面状 POI（停车场、超市轮廓）取质心；建筑轮廓已在上面收过，这里只收 poiFromTags 认得的
    if (w.tags.building) continue;
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean) as [number, number][];
    if (!pts.length) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    addPoi(w.tags, lon, lat);
  }

  // ---- 自建 POI 库 ----
  // campus/pois.yaml：公开资料检索来的充电桩、快递点、校车站点、打印店。
  // OSM 里这四类基本是空白，靠这里补。每条必须带 source；没有坐标的
  // 按锚点建筑落点（anchor），落点是近似位置，note 里写清楚。
  type PoiEntry = {
    name: string;
    category: string;
    anchor?: { id?: string; name?: string };
    coords?: [number, number];
    /** 相对锚点质心的偏移，米，[东, 北] */
    offset?: [number, number];
    aliases?: string[];
    note?: string;
    source: string;
  };
  const poiFile = join(root, "campus/pois.yaml");
  const curated: PoiEntry[] = existsSync(poiFile)
    ? ((load(readFileSync(poiFile, "utf8")) as { pois?: PoiEntry[] }).pois ?? [])
    : [];
  const poiUnmatched: string[] = [];
  const curatedCount = new Map<string, number>();
  for (const p of curated) {
    let lng: number | undefined;
    let lat: number | undefined;
    if (p.coords) {
      [lng, lat] = p.coords;
    } else if (p.anchor) {
      const b = p.anchor.id
        ? buildings.find((x) => x.properties.id === p.anchor!.id)
        : buildings.find((x) => x.properties.name === p.anchor!.name);
      if (b) [lng, lat] = centroid(b);
    }
    if (lng === undefined || lat === undefined) {
      poiUnmatched.push(p.name);
      continue;
    }
    if (p.offset) {
      lng += p.offset[0] / (111320 * Math.cos((lat * Math.PI) / 180));
      lat += p.offset[1] / 110540;
    }
    const before = places.length;
    addPlace(p.name, p.category, lng, lat, {
      category: p.category,
      source: p.source,
      aliases: p.aliases,
      note: p.note,
    });
    if (places.length > before) {
      curatedCount.set(p.category, (curatedCount.get(p.category) ?? 0) + 1);
    }
  }

  // ---- 人工修订单 ----
  // campus/edits.yaml：开发者模式里改的名字、隐藏掉或删掉的点都落在这里。
  // 每次构建重新应用，所以重跑 campus:build 不会把改动冲掉；想撤销就删掉对应那条。
  //
  // 匹配按 id（places.json 的数字 id 或 buildings.json 的 way/relation id）或名字。
  // 名字一改，同名的地点与建筑一起改——搜索列表和地图文字不能各说各话。
  type EditEntry = {
    action: "rename" | "hide" | "delete" | "set" | "add" | "group";
    /** kind 只在隐藏/删除时有意义：point 只动点，building 只动楼，不给就按 id 形态猜 */
    target: { id?: number | string; name?: string; kind?: "point" | "building" };
    /** add 用：新地点的坐标 [经度, 纬度]，名字写在 target.name */
    coords?: [number, number];
    to?: string;
    /** set 用：改归类 / 补 tags / 写备注，楼栋属性不写在代码里 */
    category?: string;
    tags?: Record<string, string>;
    note?: string;
    /** 移动点位：[经度, 纬度]。只有点能移动，建筑是面不做移动 */
    move?: [number, number];
    /** set 用：人工调重要度（越小越先摆），不传就用算出来的 */
    priority?: number;
    /** set 用：撤掉人工调的占位顺序，回到自动算的 */
    clearPriority?: boolean;
    /** group 用：把这几栋楼归到哪个已有群组（大片建筑共用一个名字），clear=true 表示退出群组 */
    group?: string;
    clear?: boolean;
  };
  type BuildingProps = {
    id: string;
    name: string | null;
    kind: string;
    area: string;
    category: Category;
    labelTier?: number;
    /** 同一片建筑共用一个名字时，只有其中一栋负责把名字画出来 */
    labelOwner?: boolean;
    /** 同档里谁先占位的排序键，越小越先摆（见 src/map/labels.ts 的 priorityFor） */
    priority?: number;
    /** 入了群组：地图上只显示群组的名字，搜索仍然按这栋楼自己的名字 */
    labelName?: string;
    groupName?: string;
    aliases?: string[];
    tags?: Record<string, string>;
    note?: string;
    source?: string;
  };
  const editsFile = join(root, "campus/edits.yaml");
  const edits: EditEntry[] = existsSync(editsFile)
    ? ((load(readFileSync(editsFile, "utf8")) as { edits?: EditEntry[] }).edits ?? [])
    : [];
  const editLog: string[] = [];
  const editMiss: string[] = [];

  // 补地点：OSM 里没有、但实地存在的（车棚、快递点、后来新建的楼），
  // 以「新增」写进修订清单，重建后就是一个正常地点，可搜、可导航、成图层上的点。
  for (const e of edits) {
    if (e?.action !== "add") continue;
    const nm = (e.target?.name ?? "").trim();
    const c = e.coords;
    if (!nm || !c || c.length !== 2) {
      editMiss.push("add：缺名字或坐标");
      continue;
    }
    if (!inCampus(c[1], c[0])) {
      editMiss.push(`add ${nm}：坐标不在校园边界内`);
      continue;
    }
    const key = `${nm}|${c[0].toFixed(4)}|${c[1].toFixed(4)}`;
    if (seen.has(key)) {
      editMiss.push(`add ${nm}：同一位置已有同名地点`);
      continue;
    }
    const cat = e.category && (POI_LABELS as Record<string, string>)[e.category] ? e.category : undefined;
    seen.add(key);
    places.push({
      id: places.length,
      name: nm,
      kind: cat ?? "poi",
      lng: c[0],
      lat: c[1],
      category: cat,
      source: "开发者模式",
      note: e.note,
    });
    editLog.push(`新增地点「${nm}」（${c[0].toFixed(5)}, ${c[1].toFixed(5)}）${cat ? ` 归类 ${cat}` : ""}`);
  }

  for (const e of edits) {
    if (!e || !e.target) continue;
    if (e.action === "add") continue;
    const wantId = e.target.id !== undefined && e.target.id !== null && e.target.id !== "";
    const wantName = e.target.name;
    const idHit = (id: number | string) => wantId && String(id) === String(e.target.id);

    // 先收集命中的名字：id 直接命中，或者名字命中
    const names = new Set<string>();
    let found = 0;
    for (const p of places) {
      if (idHit(p.id) || (!wantId && wantName !== undefined && p.name === wantName)) {
        names.add(p.name);
        found++;
      }
    }
    for (const b of buildings) {
      const bp = b.properties as unknown as BuildingProps;
      if (idHit(bp.id) || (!wantId && wantName !== undefined && bp.name === wantName)) {
        if (bp.name) names.add(bp.name);
        found++;
      }
    }
    if (!found) {
      editMiss.push(`${e.action} ${e.target.id ?? e.target.name}`);
      continue;
    }

    if (e.action === "set") {
      // 一条修订可以同时做两件事：改名 + 改属性。界面上是一个「保存」，落到这里也是一条。
      const to = e.to?.trim();
      const nextCat =
        e.category && (CATEGORIES as readonly string[]).includes(e.category)
          ? (e.category as Category)
          : undefined;
      if (e.category && !nextCat) {
        editMiss.push(`set ${e.target.id ?? e.target.name}：category「${e.category}」不是 8 个类别之一`);
      }
      let touched = 0;
      let moved = 0;
      for (const p of places) {
        if (!names.has(p.name) && !idHit(p.id)) continue;
        if (to) p.name = to;
        if (nextCat) (p as { category?: Category }).category = nextCat;
        if (e.move) {
          p.lng = e.move[0];
          p.lat = e.move[1];
          moved++;
        }
        touched++;
      }
      for (const b of buildings) {
        const bp = b.properties as unknown as BuildingProps;
        if (!((bp.name && names.has(bp.name)) || idHit(bp.id))) continue;
        if (to) bp.name = to;
        if (nextCat) bp.category = nextCat;
        if (e.tags) {
          // tags 里给空字符串＝把这个标签去掉（界面上把「所属」清空就是清掉）
          const merged: Record<string, string> = { ...(bp.tags ?? {}), ...e.tags };
          for (const [k, v] of Object.entries(e.tags)) if (v === "") delete merged[k];
          bp.tags = merged;
        }
        if (e.note !== undefined) bp.note = e.note;
        touched++;
      }
      if (e.move && !moved) editMiss.push(`move ${e.target.id ?? e.target.name}：没有匹配到任何点（建筑不能移动）`);
      if (touched) {
        editLog.push(
          `${to ? `改名 ${[...names].join("、") || e.target.id} → ${to}` : `属性 ${[...names].join("、") || e.target.id}`}：${[
            nextCat ? `归类 ${nextCat}` : "",
            e.move ? `移到位 ${e.move[0].toFixed(5)},${e.move[1].toFixed(5)}` : "",
            e.tags ? `标签 ${Object.entries(e.tags).map(([k, v]) => `${k}=${v}`).join(" ")}` : "",
            e.note !== undefined ? "备注已更新" : "",
          ]
            .filter(Boolean)
            .join("，")}`,
        );
      }
      continue;
    }

    if (e.action === "group") {
      // 加入群组：楼的地图显示名改成群组名（一片建筑共用一个名字），搜索仍按楼自己的名字。
      // 这样新收一栋进「东二区」，它就不会再单独写一遍自己的名字。
      const g = (e.group ?? "").trim();
      let n = 0;
      for (const b of buildings) {
        const bp = b.properties as unknown as BuildingProps;
        if (!(idHit(bp.id) || (bp.name && names.has(bp.name)))) continue;
        if (e.clear) {
          delete bp.labelName;
          delete bp.groupName;
          editLog.push(`退出群组：${bp.name || bp.id}`);
        } else {
          bp.labelName = g;
          bp.groupName = g;
          editLog.push(`加入群组「${g}」：${bp.name || bp.id}`);
        }
        n++;
      }
      if (!n) editMiss.push(`group ${e.target.id ?? e.target.name}：没有匹配到楼（群组只对建筑有效）`);
      continue;
    }

    if (e.action === "rename") {
      if (!e.to) continue;
      for (const old of names) {
        for (const p of places) if (p.name === old) p.name = e.to;
        for (const b of buildings) {
          const bp = b.properties as unknown as BuildingProps;
          if (bp.name === old) bp.name = e.to;
        }
        editLog.push(`改名 ${old} → ${e.to}`);
      }
      continue;
    }

    // 隐藏与删除：从输出里去掉（地图与搜索都不再出现）。
    // 只删「点」时绝不能顺着名字把同名的楼一起删掉——楼是面、点是点，两个东西
    // （之前一删就把「西二食堂」整栋楼删掉了）。
    const idText = e.target.id === undefined ? "" : String(e.target.id);
    const scope = deleteScope(e.target);

    // 先把要删的楼挑出来，记下它们的 id，好把挂在楼上的同名点一并带走
    const doomed = new Set<string>();
    if (scope !== "point") {
      for (const b of buildings) {
        const bp = b.properties as unknown as BuildingProps;
        const hit = idHit(bp.id) || (wantId === undefined && wantName !== undefined && bp.name === wantName);
        if (hit) doomed.add(bp.id);
      }
    }

    let removedPlaces = 0;
    let removedBuildings = 0;
    for (let i = places.length - 1; i >= 0; i--) {
      const p = places[i];
      const hit =
        scope === "building"
          ? !!p.dupOfBuilding && doomed.has(p.dupOfBuilding)
          : idHit(p.id) ||
            (wantId === undefined && wantName !== undefined && p.name === wantName) ||
            (scope === "both" && !!p.dupOfBuilding && doomed.has(p.dupOfBuilding));
      if (hit) {
        places.splice(i, 1);
        removedPlaces++;
      }
    }
    if (doomed.size) {
      for (let i = buildings.length - 1; i >= 0; i--) {
        const bp = buildings[i].properties as unknown as BuildingProps;
        if (doomed.has(bp.id)) {
          buildings.splice(i, 1);
          removedBuildings++;
        }
      }
    }

    editLog.push(
      `${e.action === "hide" ? "隐藏" : "删除"} ${idText || wantName || ""}` +
        `（点 ${removedPlaces} 个${removedBuildings ? `、楼 ${removedBuildings} 栋` : ""}` +
        `${scope === "point" ? "，只动点" : ""}）`,
    );
  }

  // ---- 去掉和楼重复的点 ----
  // 很多有名建筑同时也会被抓成一个地点（搜索要能用），但地图上再画一个点就成了
  // 「楼上一个点、楼还是楼」，看着像重复数据，删的时候还容易连带删掉楼。
  // 这里给这类点打个标记，地图图层会跳过它们，搜索照旧。
  const buildingNames = new Map<string, string>();
  for (const b of buildings) {
    const bp = b.properties as unknown as BuildingProps;
    if (bp.id === `relation/${BOUNDARY_RELATION}`) continue;
    if (bp.name) buildingNames.set(bp.name, bp.id);
  }
  let dupPoints = 0;
  for (const p of places) {
    const hit = buildingNames.get(p.name);
    if (!hit) continue;
    p.dupOfBuilding = hit;
    dupPoints++;
  }
  if (dupPoints) console.log(`与楼同名的点 ${dupPoints} 个：地图上不重复画点，搜索照旧`);

  // ---- 楼名显示层级 ----
  // campus/labels.yaml：哪类楼的名字在哪个缩放级别出现，写进 labelTier 供地图分层画。
  const labelsFile = join(root, "campus/labels.yaml");
  const labelsCfg = parseLabelsConfig(
    existsSync(labelsFile) ? load(readFileSync(labelsFile, "utf8")) : null,
  );
  const autoPriority = new Map<string, number>();
  for (const b of buildings) {
    const bp = b.properties as unknown as BuildingProps;
    bp.labelTier = tierForBuilding(bp.name, bp.category, labelsCfg);
    const ring = (b.geometry as unknown as { coordinates: number[][][] }).coordinates[0] ?? [];
    autoPriority.set(bp.id, 0); // 先占位，下面算完就填上真实值
    bp.priority = priorityFor({
      name: bp.name,
      category: bp.category,
      hasTags: Boolean(bp.tags && Object.keys(bp.tags).length),
      areaM2: ringAreaM2(ring as [number, number][]),
    });
    autoPriority.set(bp.id, bp.priority);
  }

  // 人工调过的重要度：edits.yaml 里的 set 带 priority 时覆盖算出来的值
  for (const e of edits) {
    if (e.action !== "set" || (typeof e.priority !== "number" && !e.clearPriority)) continue;
    const tid = typeof e.target?.id === "string" ? e.target.id : undefined;
    const tnm = typeof e.target?.name === "string" ? e.target.name : undefined;
    for (const b of buildings) {
      const bp = b.properties as unknown as BuildingProps;
      if (tid ? bp.id === tid : tnm ? bp.name === tnm : false) {
        // clearPriority：把人工调过的顺序撤掉，回到按类别/体量算出来的值
        bp.priority = e.clearPriority ? (autoPriority.get(bp.id) ?? bp.priority) : (e.priority as number);
      }
    }
  }

  // ---- 同名楼只画一次名字 ----
  // 一片建筑共用一个名字（比如整个「东二区」）时，十几栋楼各画一遍名字会糊成一团。
  // 这里按名字分组，选离这一片重心最近的一栋负责显示名字，其余的不再画字；搜索、信息卡照旧每栋都在。
  const centroidOf = (b: { geometry: { coordinates: number[][][] } }) => {
    const ring = b.geometry.coordinates[0] ?? [];
    let x = 0;
    let y = 0;
    for (const [lon, lat] of ring) {
      x += lon;
      y += lat;
    }
    const n = ring.length || 1;
    return [x / n, y / n] as [number, number];
  };
  const byName = new Map<string, { b: (typeof buildings)[number]; c: [number, number] }[]>();
  for (const b of buildings) {
    const bp0 = b.properties as unknown as BuildingProps;
    const nm = ((bp0.labelName ?? bp0.name) ?? "").trim();
    if (!nm) continue;
    const list = byName.get(nm) ?? [];
    list.push({ b, c: centroidOf(b as unknown as { geometry: { coordinates: number[][][] } }) });
    byName.set(nm, list);
  }
  let groupedNames = 0;
  let groupedHidden = 0;
  const groupLabels: { name: string; lng: number; lat: number }[] = [];
  for (const [nm, list] of byName) {
    if (list.length < 2) continue;
    groupedNames++;
    // 名字画在整片的几何中心，不挂在任何一栋楼上：挂在某栋楼上会因为那栋楼
    // 偏心而看着像那栋楼的名字。楼本身一律不画字（tier 99），
    // 由单独的 group-labels 图层在每个群组的重心写一次。
    let gx = 0;
    let gy = 0;
    for (const v of list) {
      gx += v.c[0];
      gy += v.c[1];
    }
    groupLabels.push({
      name: nm,
      lng: Number((gx / list.length).toFixed(6)),
      lat: Number((gy / list.length).toFixed(6)),
    });
    for (const v of list) {
      const bp = v.b.properties as unknown as BuildingProps;
      bp.labelTier = 99; // 99 不落在任何一个缩放档里，等于不画字
      groupedHidden++;
    }
  }
  if (groupedNames) {
    console.log(`同名楼 ${groupedNames} 组：名字画在整片重心，共 ${groupedHidden} 栋不再各画一遍`);
  }

  // ---- 写盘 ----
  const blng = boundary.length ? boundary.map((p) => p[0]) : [CAMPUS.lonMin, CAMPUS.lonMax];
  const blat = boundary.length ? boundary.map((p) => p[1]) : [CAMPUS.latMin, CAMPUS.latMax];
  const bbox: [number, number, number, number] = [
    Math.min(...blng), Math.min(...blat), Math.max(...blng), Math.max(...blat),
  ];

  // 初始视角用建筑范围，不是校园边界。校园北部是喻家山，没有建筑；
  // 按边界取中心会把镜头放到山上。
  //
  // 只统计完全在校内的建筑：跨边界的区域有一截伸到校外（最远到 114.46），
  // 把它们的顶点算进来会把 view 撑到校园外面去。
  const inner = buildings.filter((b) =>
    b.geometry.coordinates[0].every(([lon, lat]) => inCampus(lat, lon)),
  );
  const bx = inner.flatMap((b) => b.geometry.coordinates[0].map((p) => p[0]));
  const by = inner.flatMap((b) => b.geometry.coordinates[0].map((p) => p[1]));
  const view: [number, number, number, number] = bx.length
    ? [Math.min(...bx), Math.min(...by), Math.max(...bx), Math.max(...by)]
    : bbox;

  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, "group-labels.json"),
    JSON.stringify({
      type: "FeatureCollection",
      features: groupLabels.map((g) => ({
        type: "Feature",
        // 群组名是按用户要求起的区域名，比一般楼名更该先占位
        properties: { name: g.name, priority: 6000 },
        geometry: { type: "Point", coordinates: [g.lng, g.lat] },
      })),
    }),
  );
  writeFileSync(
    join(outDir, "graph.json"),
    JSON.stringify({
      bbox,
      mainRoot,
      nodes: graphNodes.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]),
      edges,
    }),
  );
  writeFileSync(join(outDir, "places.json"), JSON.stringify(places));
  writeFileSync(
    join(outDir, "buildings.json"),
    JSON.stringify({ type: "FeatureCollection", features: buildings }),
  );
  writeFileSync(
    join(outDir, "boundary.json"),
    JSON.stringify({ bbox, view, margin: CAMERA_MARGIN, ring: boundary }),
  );

  const kinds = new Map<string, number>();
  for (const p of places) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);
  const namedBuildings = buildings.filter((b) => b.properties.name).length;
  const cats = new Map<string, number>();
  for (const b of buildings) cats.set(b.properties.category, (cats.get(b.properties.category) ?? 0) + 1);

  console.log(`\n路网：${keptWays} 条 way → ${graphNodes.length} 节点，${edges.length} 边`);
  console.log(`连通分量 ${sizes.size} 个，主分量 ${largest}/${graphNodes.length} = ${mainPct.toFixed(1)}%`);
  console.log(`建筑 ${buildings.length} 栋，其中有名字 ${namedBuildings} 栋`);
  if (clippedBuildings) console.log(`伸出边界被裁回校内的多边形 ${clippedBuildings} 个`);
  console.log(`建筑分类：`);
  for (const [k, n] of [...cats].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(10)} ${n}`);
  }
  if (annotations.length) {
    const ok = annotations.length - unmatched.length - conflicts.length;
    console.log(`标注 ${annotations.length} 条，合并成功 ${ok} 条`);
    if (unmatched.length) {
      console.log(`⚠ 以下标注匹配不到建筑，检查 match.id / match.name / match.near：`);
      for (const u of unmatched) console.log(`    ${u}`);
    }
    if (conflicts.length) {
      console.log(`⚠ 以下标注与已有楼名冲突，已跳过：`);
      for (const c of conflicts) console.log(`    ${c}`);
    }
  }
  console.log(`地点 ${places.length} 个：`);
  for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    console.log(`  ${k.padEnd(16)} ${n}`);
  }
  if (poiCount.size) {
    console.log(`POI 按类别（OSM）：`);
    for (const [k, n] of [...poiCount].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${k.padEnd(10)} ${n}`);
    }
  }
  if (curated.length) {
    const ok = curated.length - poiUnmatched.length;
    console.log(`自建 POI ${curated.length} 条，入库 ${ok} 条（全部带来源）：`);
    for (const [k, n] of [...curatedCount].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${k.padEnd(10)} ${n}`);
    }
    if (poiUnmatched.length) {
      console.log(`⚠ 以下自建 POI 锚点匹配不到，检查 anchor / coords：`);
      for (const u of poiUnmatched) console.log(`    ${u}`);
    }
  }
  if (edits.length) {
    console.log(`人工修订 ${edits.length} 条，生效 ${editLog.length} 处：`);
    for (const l of editLog) console.log(`  ${l}`);
    if (editMiss.length) {
      console.log(`⚠ 以下修订找不到目标，检查 edits.yaml 里的 id / name：`);
      for (const m of editMiss) console.log(`    ${m}`);
    }
  }
  const tierCount = new Map<number, number>();
  for (const b of buildings) {
    const t = (b.properties as unknown as BuildingProps).labelTier ?? 3;
    tierCount.set(t, (tierCount.get(t) ?? 0) + 1);
  }
  const tierLine = (Object.keys(LABEL_MIN_ZOOM) as unknown as (keyof typeof LABEL_MIN_ZOOM)[])
    .map((k) => `${LABEL_MIN_ZOOM[k]} 级 ${tierCount.get(Number(k)) ?? 0} 栋`)
    .join("，");
  console.log(`楼名层级：${tierLine}，同名/同组不重复画 ${tierCount.get(99) ?? 0} 栋`);
  console.log(`\n写入 campus/graph.json、places.json、buildings.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
