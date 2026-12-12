#!/usr/bin/env node
// 校园底图构建 v2：全部由真实数据程序化绘制，不使用 AI 生成的整图。
//   输入  campus/osm.xml.gz（水体/林地/公园/球场/道路/山峰）、campus/buildings.json、campus/places.json
//   输出  public/game/assets/map/terrain.png     像素风地形（草地/公园/林地/山体/球场/水体/树/道路）
//         public/game/assets/map/buildings.svg   2.5D 楼栋（真实轮廓 + 挤出墙体），按批次分组供分批弹出
//         public/game/data/places.json           地点（地标 + 有名楼栋）
//         public/game/data/map-meta.json         画布尺寸与投影参数（前端用同一投影把经纬度换成像素）
// 用法：node scripts/game/build-map.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readOsm, collectAreas, collectLines, collectTaggedNodes } from "./lib/osm.mjs";
import { buildVegetation } from "./lib/veg.mjs";
import { renderVegetation } from "./lib/veg-raster.mjs";
import { Raster, Mask, hex, mix, hash2, valueNoise } from "./lib/raster.mjs";

// 无名邻楼的挂名（恩明楼旁的启明楼，2026-12-12 用户指认）
// 用户在开发者模式里改过的名字：固化到这里，重建地图时不丢（来源=2026-12-12 晚上的手工改名）
const NAME_OVERRIDES = {
  "way/1528757551": "启明楼",
  "way/103495766": "西边体育馆",
  "way/1231916819": "柏景阁",
  "way/1487063537": "新博公寓",
  "way/1487063536": "新博公寓2",
  "relation/14697753": "光谷体育中心",
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const P = (...a) => path.join(ROOT, ...a);
const readJson = (f) => JSON.parse(fs.readFileSync(P(f), "utf8"));
const OUT_MAP = P("public/game/assets/map");
const OUT_DATA = P("public/game/data");
fs.mkdirSync(OUT_MAP, { recursive: true });
fs.mkdirSync(OUT_DATA, { recursive: true });

// ───────────────────────── 画布与投影 ─────────────────────────
const MPP = 2.5; // 每像素米数
const SS = 2; // 超采样倍数
const MARGIN_M = 760; // 校园视野外留一大圈，给未探索的云雾
const boundary = readJson("campus/boundary.json");
const [VW, VS, VE, VN] = boundary.view;
const KX = Math.cos((((VN + VS) / 2) * Math.PI) / 180) * 111320; // 米/经度
const KY = 111320; // 米/纬度
const LNG0 = VW - MARGIN_M / KX;
const LAT0 = VN + MARGIN_M / KY;
const LNG1 = VE + MARGIN_M / KX;
const LAT1 = VS - MARGIN_M / KY;
const WIDTH = Math.round(((LNG1 - LNG0) * KX) / MPP);
const HEIGHT = Math.round(((LAT0 - LAT1) * KY) / MPP);
const IW = WIDTH * SS;
const IH = HEIGHT * SS;
/** 经纬度 → 画布像素（s=1 为输出像素，s=SS 为内部超采样像素） */
const px = (lng, lat, s = 1) => [(((lng - LNG0) * KX) / MPP) * s, (((LAT0 - lat) * KY) / MPP) * s];
const toPx = (ring, s = 1) => ring.map(([lng, lat]) => px(lng, lat, s));
const inCanvas = (lng, lat) => lng >= LNG0 - 0.01 && lng <= LNG1 + 0.01 && lat >= LAT1 - 0.01 && lat <= LAT0 + 0.01;

// ───────────────────────── 色板（取自队友地图的量化色） ─────────────────────────
const C = {
  grassA: hex("#a3be55"),
  grassB: hex("#9ab550"),
  grassC: hex("#adc55c"),
  grassLight: hex("#bdd06a"),
  grassDark: hex("#8aa847"),
  park: hex("#b4cc62"),
  parkDark: hex("#a2bd55"),
  forest: hex("#6f9a40"),
  forestLight: hex("#7fa94a"),
  forestDark: hex("#5c8536"),
  water: hex("#53adab"),
  waterEdge: hex("#3f9795"),
  waterLight: hex("#9ccdc9"),
  waterDark: hex("#46a09e"),
  pitch: hex("#8fbf55"),
  pitchLine: hex("#e6f0cf"),
  track: hex("#d9b98d"),
  roadCase: hex("#b9a48c"),
  roadFill: hex("#f1e6d6"),
  footCase: hex("#cbb9a2"),
  footFill: hex("#eadfce"),
  mist: hex("#dfe9c8"),
  fogA: hex("#9db9cb"),
  fogB: hex("#7fa3ba"),
  fogC: hex("#6a92ad"),
  fogLight: hex("#dcebf2"),
  shade: [58, 44, 30],
};
const TREES = [
  { dark: hex("#256e38"), mid: hex("#48832e"), light: hex("#7fae4a") },
  { dark: hex("#1f4824"), mid: hex("#3f7a34"), light: hex("#6fa043") },
  { dark: hex("#0d4d2e"), mid: hex("#2f6b3a"), light: hex("#579746") },
];
const PALETTE = [
  C.grassA, C.grassB, C.grassC, C.grassLight, C.grassDark, C.park, C.parkDark,
  C.forest, C.forestLight, C.forestDark, C.water, C.waterEdge, C.waterLight, C.waterDark,
  C.pitch, C.pitchLine, C.track, C.roadCase, C.roadFill, C.footCase, C.footFill, C.mist,
  C.fogA, C.fogB, C.fogC, C.fogLight,
  // 雾的层次（新分支的蓝色云雾）：多给几档，量化后才有云絮的明暗，不然边界外会糊成一片纯色
  hex("#8fb0c4"), hex("#a4bfce"), hex("#bad0db"), hex("#cfdee8"), hex("#dcebf2"), hex("#eaf3f7"),
  hex("#5f8aa6"), hex("#527e9b"), hex("#46708d"),
  ...TREES.flatMap((t) => [t.dark, t.mid, t.light]),
  hex("#7c9c40"), hex("#93b04c"), hex("#c7d88a"), hex("#d3c5bd"), hex("#e4d8d4"),
].map((c) => c.map(Math.round));

// ───────────────────────── 数据 ─────────────────────────
const osm = readOsm(P("campus/osm.xml.gz"));
const buildingFC = readJson("campus/buildings.json");
const placeRows = readJson("campus/places.json");

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
const bboxOf = (r) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
};
const pointInRing = (x, y, r) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** 取面要素，过滤掉视野外和坏多边形（bbox 大得离谱的拼接错误）。 */
function areas(pred, label) {
  const all = collectAreas(osm, pred);
  const ok = [];
  const skipped = [];
  for (const a of all) {
    const ring = toPx(a.outer, SS);
    const b = bboxOf(ring);
    const touches = b.x1 >= 0 && b.y1 >= 0 && b.x0 <= IW && b.y0 <= IH;
    const sane = b.x1 - b.x0 < IW * 3 && b.y1 - b.y0 < IH * 3;
    if (!touches) continue;
    if (!sane) {
      skipped.push(`${a.id}${a.name ? `(${a.name})` : ""} ${Math.round(b.x1 - b.x0)}×${Math.round(b.y1 - b.y0)}`);
      continue;
    }
    ok.push({ ...a, ring, holesPx: a.holes.map((h) => toPx(h, SS)) });
  }
  if (skipped.length) console.log(`  ! ${label} 跳过坏多边形：${skipped.join("、")}`);
  return ok;
}

const water = areas((t) => t.natural === "water" || t.water || t.landuse === "reservoir" || t.natural === "bay", "水体");
const forest = areas((t) => t.landuse === "forest" || t.natural === "wood", "林地");
const park = areas(
  (t) =>
    t.leisure === "park" ||
    t.leisure === "garden" ||
    t.landuse === "grass" ||
    t.landuse === "meadow" ||
    t.landuse === "village_green" ||
    t.landuse === "recreation_ground" ||
    t.natural === "scrub",
  "公园绿地",
);
const pitch = areas((t) => t.leisure === "pitch" || t.leisure === "track" || t.leisure === "stadium", "球场");
// 球场/跑道/体育场：这些面里不会长出楼（数据里有些场馆被标成 building，要挡掉）
const pitchMask = new Mask(IW, IH);
for (const a of pitch) pitchMask.fillPoly([a.ring, ...a.holesPx], 1);
const peaks = collectTaggedNodes(osm, (t) => t.natural === "peak")
  .filter((n) => inCanvas(n.lon, n.lat))
  .map((n) => ({ name: n.tags.name || "", lng: n.lon, lat: n.lat, radiusM: /喻家山/.test(n.tags.name || "") ? 620 : 380 }));

const ROAD_W = {
  trunk: 7, trunk_link: 5, primary: 6.5, primary_link: 4.5, secondary: 5.5, secondary_link: 4.5,
  tertiary: 5, tertiary_link: 4, unclassified: 4.2, residential: 4.2, living_street: 4,
  service: 3.2, pedestrian: 4, footway: 2.4, path: 2.4, cycleway: 2.4, steps: 2.4, track: 2.8,
};
const FOOT = new Set(["footway", "path", "cycleway", "steps", "track"]);
const roads = collectLines(osm, (t) => ROAD_W[t.highway] && t.tunnel !== "yes" && t.area !== "yes")
  .map((r) => ({ ...r, pts: toPx(r.coords, SS), w: ROAD_W[r.tags.highway] * SS, foot: FOOT.has(r.tags.highway) }))
  .filter((r) => r.pts.length >= 2);

// ───────────────────────── 光栅层 ─────────────────────────
const R = new Raster(IW, IH);
const waterMask = new Mask(IW, IH);
const forestMask = new Mask(IW, IH);
const parkMask = new Mask(IW, IH);
const roadMask = new Mask(IW, IH);
const buildingMask = new Mask(IW, IH);
const t0 = Date.now();

// 1 草地：三层噪声 + 细颗粒
for (let y = 0; y < IH; y++) {
  for (let x = 0; x < IW; x++) {
    const n = valueNoise(x, y, 52 * SS, 11) * 0.62 + valueNoise(x, y, 15 * SS, 23) * 0.38;
    const g = hash2(x, y, 7);
    let c = n < 0.44 ? C.grassB : n > 0.6 ? C.grassC : C.grassA;
    if (g > 0.94) c = C.grassLight;
    else if (g < 0.04) c = C.grassDark;
    R.blend(x, y, c);
  }
}

// 2 公园绿地
for (const a of park) {
  R.fillPoly([a.ring, ...a.holesPx], C.park);
  parkMask.fillPoly([a.ring, ...a.holesPx], 1);
}

// 3 林地（先平涂，再按噪声打明暗）
for (const a of forest) {
  R.fillPoly([a.ring, ...a.holesPx], C.forest);
  forestMask.fillPoly([a.ring, ...a.holesPx], 1);
}
for (let y = 0; y < IH; y++) {
  for (let x = 0; x < IW; x++) {
    if (!forestMask.at(x, y)) continue;
    const n = valueNoise(x, y, 9 * SS, 31);
    if (n > 0.58) R.blend(x, y, C.forestLight, 0.85);
    else if (n < 0.4) R.blend(x, y, C.forestDark, 0.85);
  }
}

// 4 山体明暗（光从西北来）
for (const p of peaks) {
  const [cx, cy] = px(p.lng, p.lat, SS);
  const rad = (p.radiusM / MPP) * SS;
  const x0 = Math.max(0, Math.floor(cx - rad));
  const x1 = Math.min(IW - 1, Math.ceil(cx + rad));
  const y0 = Math.max(0, Math.floor(cy - rad));
  const y1 = Math.min(IH - 1, Math.ceil(cy + rad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy) / rad;
      if (d >= 1) continue;
      const lit = d < 0.02 ? 0 : (-(dx / (d * rad)) * 0.7 - (dy / (d * rad)) * 0.7); // 西北侧受光
      const amt = Math.pow(1 - d, 1.4) * 0.46 * lit;
      R.blend(x, y, [24, 60, 28], Math.pow(1 - d, 1.2) * 0.12); // 山体整体略深
      if (amt > 0) R.blend(x, y, [255, 255, 215], amt);
      else R.blend(x, y, [20, 52, 26], -amt);
    }
  }
}

// 5 球场 / 跑道
for (const a of pitch) {
  const isTrack = a.tags.leisure === "track" || a.tags.sport === "athletics";
  R.fillPoly(a.ring, isTrack ? C.track : C.pitch);
  R.strokeLine(a.ring, 1.3 * SS, C.pitchLine, 0.9);
}

// 6 水体
for (const a of water) {
  R.fillPoly([a.ring, ...a.holesPx], C.water);
  waterMask.fillPoly([a.ring, ...a.holesPx], 1);
  R.strokeLine(a.ring, 2.6 * SS, C.waterEdge, 0.9);
}
for (let y = 0; y < IH; y++) {
  for (let x = 0; x < IW; x++) {
    if (!waterMask.at(x, y)) continue;
    const g = hash2(x >> 2, y >> 1, 91);
    if (g > 0.985) R.blend(x, y, C.waterLight, 0.9);
    else if (g < 0.012) R.blend(x, y, C.waterDark, 0.9);
  }
}

// 7 植被在道路画完后生成（见 8.5），这样树不会长到路上
// 8 道路：先步道，再主路；先描边，再填充
const byWidth = (a, b) => b.w - a.w;
for (const r of roads.filter((x) => x.foot).sort(byWidth)) {
  R.strokeLine(r.pts, r.w + 1.6 * SS, C.footCase);
  roadMask.strokeLine(r.pts, r.w + 3 * SS, 1);
}
for (const r of roads.filter((x) => x.foot).sort(byWidth)) R.strokeLine(r.pts, r.w, C.footFill);
for (const r of roads.filter((x) => !x.foot).sort(byWidth)) {
  R.strokeLine(r.pts, r.w + 2.2 * SS, C.roadCase);
  roadMask.strokeLine(r.pts, r.w + 4 * SS, 1);
}
for (const r of roads.filter((x) => !x.foot).sort(byWidth)) R.strokeLine(r.pts, r.w, C.roadFill);

// 8.5 植被：树 / 灌木 / 花草，全部矢量实体，与楼栋一起排序（树能挡楼，楼也能挡树）
const boundRing = toPx(boundary.ring, SS);
const boundMask = new Mask(IW, IH);
boundMask.fillPoly(boundRing, 1);
const inBound = (x, y) => boundMask.at(x, y);
const CAT = {
  college: { roof: "#d0906c", roofLight: "#e2ad8c", roofDeep: "#b97a59", batch: 0 },
  teaching: { roof: "#d6b071", roofLight: "#e8c995", roofDeep: "#bd975c", batch: 0 },
  dorm: { roof: "#d2a184", roofLight: "#e3bda4", roofDeep: "#b9886c", batch: 1 },
  canteen: { roof: "#d99a90", roofLight: "#e9b7ae", roofDeep: "#c07f75", batch: 2 },
  sports: { roof: "#a6bd91", roofLight: "#bfd2ab", roofDeep: "#8da277", batch: 2 },
  public: { roof: "#dcc9a3", roofLight: "#eddfc2", roofDeep: "#c4af8a", batch: 2 },
  staff: { roof: "#c4b6a5", roofLight: "#d6c9ba", roofDeep: "#ab9d8c", batch: 3 },
  other: { roof: "#cfc5b8", roofLight: "#e0d7cb", roofDeep: "#b6aa9c", batch: 3 },
};
const H_RANGE = {
  college: [10, 18], teaching: [11, 19], public: [12, 22], dorm: [15, 25],
  canteen: [8, 13], sports: [6, 10], staff: [9, 15], other: [6, 12],
};
const WALL = { front: "#f6ead9", left: "#e6d8c7", right: "#cdbcab" };
const OUTLINE = "#54402f";
const simplify = (ring, tol) => {
  const out = [ring[0]];
  for (let i = 1; i < ring.length - 1; i++) {
    const p = ring[i];
    const q = out[out.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= tol) out.push(p);
  }
  if (out.length < 3) return ring;
  out.push(ring[0]);
  return out;
};


const bd = [];
let skippedBig = 0;
let skippedPitch = 0;
for (const f of buildingFC.features) {
  const g = f.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const cat = CAT[f.properties.category] ? f.properties.category : "other";
  const meta = CAT[cat];
  for (const poly of polys) {
    const raw = toPx(poly[0]);
    if (raw.length < 4) continue;
    const areaRaw = Math.abs(ringArea(raw));
    if (areaRaw > 60000) {
      skippedBig++;
      if (process.env.DBG) console.log("skip-big", f.properties.id, f.properties.name, areaRaw);
      continue;
    }
    const ring = simplify(raw, 0.8);
    const area = Math.abs(ringArea(ring));
    if (area < 4) continue;
    const [lo, hi] = H_RANGE[cat];
    const h = area < 14 ? Math.max(3, (lo + (hi - lo) * Math.min(1, Math.sqrt(area) / 13)) * 0.55) : lo + (hi - lo) * Math.min(1, Math.sqrt(area) / 13);
    const maxY = Math.max(...ring.map((p) => p[1]));
    const ccx = ring.reduce((a, p) => a + p[0], 0) / ring.length;
    const ccy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const nm = NAME_OVERRIDES[f.properties.id] ?? (f.properties.name || "");
    const open = /操场|足球场|篮球场|网球场|排球场|球场|田径|泳池|游泳池|看台|体育场/.test(nm);
    // 只有「球场本身」和球场里没有名字的看台/棚子才不算楼；有名字的院系楼哪怕压到球场也照画
    const VENUE = /^(光谷体育馆|韵苑体育馆|游泳馆|球类馆|健身馆|体育部仓库|东体育馆|西体育馆)$/;
    if (open || (pitchMask.at(ccx * SS, ccy * SS) && !VENUE.test(nm))) {
      skippedPitch++;
      if (process.env.DBG && /东九/.test(nm)) console.log("skip-pitch", f.properties.id, nm, areaRaw, open);
      continue;
    }
    bd.push({ id: f.properties.id, name: nm || "", cat, meta, ring, area, h, maxY, open, tier: f.properties.labelTier });
  }
}
// 楼栋掩码（给树让位）
for (const b of bd) buildingMask.fillPoly(b.ring.map(([x, y]) => [x * SS, y * SS]), 1);
bd.sort((a, b) => a.maxY - b.maxY);

// 楼栋包围盒（内部像素）提前算好，交给植被做留白：树根不能贴墙长
const vegBoxes = bd.filter((b) => !b.open).map((b) => {
  const bb = bboxOf(b.ring);
  return { x0: bb.x0 * SS, y0: bb.y0 * SS, x1: bb.x1 * SS, y1: bb.y1 * SS };
});
const veg = buildVegetation({
  waterMask, roadMask, pitchMask, forestMask, parkMask, buildingMask, roads, inBound, SS, boxes: vegBoxes,
});
const treeCount = veg.counts.trees;

// 9 边界之外是未开发区域：整片云雾；边界内侧再晕一圈，让校园像是从雾里长出来
for (let y = 0; y < IH; y++) {
  for (let x = 0; x < IW; x++) {
    if (boundMask.at(x, y)) continue;
    const n = valueNoise(x * 0.008, y * 0.008, 1, 17);
    const m = valueNoise(x * 0.022 + 40, y * 0.022, 1, 23);
    const base = mix(C.fogC, C.fogA, 0.28 + n * 0.5 + m * 0.16);
    R.blend(x, y, base, 0.96);
    // 云团：低频噪声做成一块块发亮的絮状，边界外看起来像没探索过的雾
    const billow = valueNoise(x * 0.014 + 90, y * 0.014, 1, 31);
    if (billow > 0.56) R.blend(x, y, C.fogLight, Math.min(0.5, (billow - 0.56) * 1.15));
    const glow = Math.max(0, valueNoise(x * 0.05, y * 0.05, 1, 29) - 0.66) * 0.8;
    if (glow > 0) R.blend(x, y, C.fogLight, glow * 0.55);
  }
}
// 边界内侧的雾带：一圈圈叠加，越靠外越白
const band = (w) => {
  const m = new Mask(IW, IH);
  m.strokeLine(boundRing, w, 1);
  return m;
};
const bands = [
  [34 * SS, 0.05],
  [22 * SS, 0.06],
  [14 * SS, 0.07],
  [8 * SS, 0.08],
  [4 * SS, 0.09],
].map(([w, a]) => [band(w), a]);
for (let y = 0; y < IH; y++) {
  for (let x = 0; x < IW; x++) {
    if (!boundMask.at(x, y)) continue;
    let a = 0;
    for (const [m, w] of bands) if (m.at(x, y)) a += w;
    if (a > 0) R.blend(x, y, C.fogA, Math.min(0.5, a));
  }
}

// 10 降采样 + 量化到固定色板 + PNG
const small = R.downsample(SS);
const cache = new Map();
const nearest = (r, g, b) => {
  const key = (r << 16) | (g << 8) | b;
  let hit = cache.get(key);
  if (hit !== undefined) return hit;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < PALETTE.length; i++) {
    const p = PALETTE[i];
    const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  cache.set(key, best);
  return best;
};
for (let i = 0; i < small.data.length; i += 4) {
  const p = PALETTE[nearest(small.data[i], small.data[i + 1], small.data[i + 2])];
  small.data[i] = p[0];
  small.data[i + 1] = p[1];
  small.data[i + 2] = p[2];
  small.data[i + 3] = 255;
}
const { encodePNG } = await import("./lib/raster.mjs");
fs.writeFileSync(path.join(OUT_MAP, "terrain.png"), encodePNG(small.width, small.height, small.data));

// ───────────────────────── 楼栋 SVG（2.5D） ─────────────────────────
const f1 = (n) => (Math.round(n * 10) / 10).toString();
const rgbCss = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const pathOf = (pts, close = true) =>
  `M${pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join("L")}${close ? "Z" : ""}`;



const svg = [];
svg.push(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" shape-rendering="geometricPrecision">`,
);
svg.push(
  `<defs>` +
    [
      ["wf", WALL.front, "#9a8468"],
      ["wl", WALL.left, "#85705a"],
      ["wr", WALL.right, "#6f5d4a"],
    ]
      .map(
        ([id, base, win]) =>
          `<pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="${base}"/><rect x="1" y="1.1" width="2.2" height="2.6" fill="${win}"/></pattern>`,
      )
      .join("") +
    `</defs>`,
);
const drawn = bd.filter((b) => !b.open);
console.log(`  露天运动场不画成楼：${bd.length - drawn.length} 个（其中球场范围里 ${skippedPitch} 个）`);

// 用户反馈：插画楼贴在底图上与真实轮廓对不上，全部恢复矢量楼；插画只留在地点卡 hero。
const buildingSprites = [];
// 分批弹出用的序号与质心（批次：0 学院/教学楼 · 1 宿舍 · 2 食堂/运动/公共 · 3 其余）
const idxCount = [0, 0, 0, 0];
for (const b of drawn) {
  b.idx = idxCount[b.meta.batch]++;
  b.cx = b.ring.reduce((a, p) => a + p[0], 0) / b.ring.length;
  b.cy = b.ring.reduce((a, p) => a + p[1], 0) / b.ring.length;
}

// 墙与屋顶的配色：奶油墙面 + 陶土/青瓦屋顶，跟队友分支的纸面像素风统一
const WALL_BY_CAT = {
  college: ["#f9eeda", "#e7d3b4", "#d2bc9a"],
  teaching: ["#fbf1dc", "#ead8ba", "#d5c19e"],
  dorm: ["#f7e8d2", "#e5cfb2", "#cfb794"],
  canteen: ["#f9e7d8", "#e8cfbc", "#d2b69e"],
  public: ["#f8efd9", "#e6d7bb", "#d0bf9f"],
  sports: ["#eff0da", "#dde0c4", "#c8cbaa"],
  staff: ["#f4ebdf", "#e2d6c6", "#ccbfae"],
  other: ["#f1eae0", "#dfd5c8", "#c9bdae"],
  museum: ["#f0dcc4", "#dcc3a6", "#c4a98a"],
};
const ROOF_BY_CAT = {
  college: ["#cf7f63", "#e09a7d", "#a9624a"],
  teaching: ["#d9a45f", "#e8bd84", "#b8863f"],
  dorm: ["#c98f74", "#dfa88d", "#a97157"],
  canteen: ["#cf8a80", "#e3a79d", "#a96a61"],
  public: ["#d8c08a", "#ecd9ab", "#b39d6c"],
  sports: ["#9fb98a", "#b8cfa5", "#849c70"],
  staff: ["#bfae98", "#d4c5b2", "#9f907c"],
  other: ["#c9bfae", "#dcd3c3", "#ab9f8f"],
};
const GLASS = "#5f7d78";
const LIT = "#f6d489";

// 地面投影（先画一层，太阳在西北）
const shadowItems = [];
for (const b of drawn) {
  const off = b.ring.map(([x, y]) => [x + b.h * 0.3, y + b.h * 0.16]);
  shadowItems.push({ b: b.meta.batch, v: `<path class="bds" data-b="${b.meta.batch}" data-i="${b.idx}" data-cx="${f1(b.cx)}" data-cy="${f1(b.cy)}" d="${pathOf(off)}" fill="#3a2c1e" fill-opacity="0.13"/>` });
}

// 屋顶瓦纹：一层很淡的横线，避免大屋顶发空
svg.push(`<defs><pattern id="tiles" width="6" height="3.4" patternUnits="userSpaceOnUse"><rect width="6" height="3.4" fill="none"/><rect y="3" width="6" height="0.6" fill="#4a3526" fill-opacity="0.16"/></pattern></defs>`);
// 植被符号：一棵树/一丛灌木只定义一次，实例用 <use> 引用，文件才不会爆
// 雾团不加动画：SVG 里任何动画都会让整张图每帧重绘，帧率掉一半
svg.push(`<style>.vg-sh{fill:rgba(58,44,30,.16)} #fog-banks image{opacity:.5}</style>`);


const wallFill = (cat, kind) => (WALL_BY_CAT[cat] ?? WALL_BY_CAT.other)[kind === "front" ? 0 : kind === "left" ? 1 : 2];

/** 墙面上的窗格：按墙的长短算行列，靠哈希决定哪扇亮着。
 *  同一栋楼的窗合并成 2 条 path（亮窗/玻璃），否则六千多扇窗会把 DOM 拖垮。 */
const windowsOf = (a, c, h, cat, b) => {
  const dx = c[0] - a[0];
  const dy = c[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 7 || h < 6) return "";
  const ux = dx / len;
  const uy = dy / len;
  const rows = Math.max(1, Math.min(4, Math.round(h / 6)));
  const cols = Math.floor((len - 3.4) / 4.4);
  if (cols < 1) return "";
  const start = (len - cols * 4.4) / 2 + 1;
  const at = (t, down) => [a[0] + ux * t, a[1] + uy * t + down];
  let lit = "";
  let glass = "";
  let sill = "";
  let balcony = "";
  if (cat === "dorm" && len > 16) {
    // 宿舍：阳台横带 + 栏杆点
    balcony += `<path d="${pathOf([a, c, [c[0], c[1] + 6], [a[0], a[1] + 6]])}" fill="#fff6e2" fill-opacity="0.5"/>`;
    balcony += `<path d="M${f1(a[0])} ${f1(a[1] + 6)}L${f1(c[0])} ${f1(c[1] + 6)}" stroke="${OUTLINE}" stroke-opacity="0.45" stroke-width="0.6"/>`;
    let rails = "";
    for (let t = 1.5; t < len; t += 2.4) {
      const [rx, ry] = at(t, 0);
      rails += `M${f1(rx)} ${f1(ry + 3.4)}L${f1(rx)} ${f1(ry + 6)}`;
    }
    balcony += `<path d="${rails}" stroke="${OUTLINE}" stroke-opacity="0.32" stroke-width="0.5"/>`;
  }
  for (let r = 0; r < rows; r++) {
    const y0 = 2.6 + r * ((h - 4) / rows);
    for (let ci = 0; ci < cols; ci++) {
      const t = start + ci * 4.4;
      const [x1, y1] = at(t, y0);
      const [x2, y2] = at(t + 2.6, y0);
      const seg = `M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}L${f1(x2)} ${f1(y2 + 3)}L${f1(x1)} ${f1(y1 + 3)}Z`;
      if (hash2(b.idx * 17 + ci, r * 31 + b.meta.batch, 131) > 0.87) lit += seg;
      else glass += seg;
    }
    const [sx1, sy1] = at(start, y0 + 3);
    const [sx2, sy2] = at(start + cols * 4.4, y0 + 3);
    sill += `M${f1(sx1)} ${f1(sy1)}L${f1(sx2)} ${f1(sy2)}`;
  }
  let out = balcony;
  if (lit) out += `<path class="win bd-detail" d="${lit}" fill="${LIT}" fill-opacity="0.95"/>`;
  if (glass) out += `<path class="win bd-detail" d="${glass}" fill="${GLASS}" fill-opacity="0.7"/>`;
  out += `<path class="bd-detail" d="${sill}" stroke="${OUTLINE}" stroke-opacity="0.22" stroke-width="0.5"/>`;
  return out;
};

const batchCount = [0, 0, 0, 0];
const bdItems = [];
const bdBoxes = [];
for (const b of drawn) {
  const body = [];
  const ring = b.ring;
  const signed = ringArea(ring);
  const cat = b.cat;
  const meta = b.meta;
  const paint = /校史馆/.test(b.name) ? "museum" : cat;
  const tint = hash2(b.idx + 7, meta.batch, 211);
  const roofC = mix(hex(ROOF_BY_CAT[paint]?.[0] ?? ROOF_BY_CAT.other[0]), hex(ROOF_BY_CAT[paint]?.[1] ?? ROOF_BY_CAT.other[1]), tint * 0.5);
  const walls = [];
  const hl = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const c = ring[i + 1];
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 0.6) continue;
    // 向外法线（屏幕坐标 y 向下）
    const nx = signed > 0 ? dy / len : -dy / len;
    const ny = signed > 0 ? -dx / len : dx / len;
    if (ny > 0.08) {
      const kind = Math.abs(nx) < 0.35 ? "front" : nx < 0 ? "left" : "right";
      walls.push({ a, c, kind, len });
    } else if (ny < -0.35) {
      hl.push(`M${f1(a[0])} ${f1(a[1])}L${f1(c[0])} ${f1(c[1])}`);
    }
  }
  batchCount[meta.batch]++;
  body.push(`<g class="bd" data-b="${meta.batch}" data-i="${b.idx}" data-cat="${cat}" data-id="${b.id}" data-cx="${f1(b.cx)}" data-cy="${f1(b.cy)}">`);

  // 墙：先画墙，再压屋顶，屋檐会自然盖住墙顶
  for (const w of walls) {
    const d = pathOf([w.a, w.c, [w.c[0], w.c[1] + b.h], [w.a[0], w.a[1] + b.h]]);
    body.push(`<path class="bd-wall" d="${d}" fill="${wallFill(paint, w.kind)}" stroke="${OUTLINE}" stroke-opacity="0.55" stroke-width="0.55" stroke-linejoin="round"/>`);
    // 墙脚压深一点，楼才不像浮在空中
    body.push(`<path d="M${f1(w.a[0])} ${f1(w.a[1] + b.h)}L${f1(w.c[0])} ${f1(w.c[1] + b.h)}" stroke="${OUTLINE}" stroke-opacity="0.35" stroke-width="0.8"/>`);
    if (b.area > 14) body.push(windowsOf(w.a, w.c, b.h, cat, b));
    // 校史馆：正面加一排柱廊和山花，跟普通教学楼区分开
    if (paint === "museum" && w.kind === "front" && w.len > 12) {
      const ux = (w.c[0] - w.a[0]) / w.len;
      const uy = (w.c[1] - w.a[1]) / w.len;
      const colH = Math.min(b.h * 0.72, 13);
      for (const t of [0.12, 0.36, 0.64, 0.88]) {
        const px0 = w.a[0] + ux * w.len * t;
        const py0 = w.a[1] + uy * w.len * t;
        body.push(`<path d="M${f1(px0 - 0.5)} ${f1(py0 + b.h)}v-${f1(colH)}h1v${f1(colH)}z" fill="#f6efe0" stroke="${OUTLINE}" stroke-opacity="0.55" stroke-width="0.4"/>`);
      }
      const mx = (w.a[0] + w.c[0]) / 2;
      const my = (w.a[1] + w.c[1]) / 2;
      body.push(`<path d="M${f1(mx - w.len * 0.4)} ${f1(my + b.h - colH)}l${f1(w.len * 0.4)} -5l${f1(w.len * 0.4)} 5z" fill="#f3e7cf" stroke="${OUTLINE}" stroke-opacity="0.6" stroke-width="0.5"/>`);
      body.push(`<path d="M${f1(mx - w.len * 0.44)} ${f1(my + b.h - colH)}h${f1(w.len * 0.88)}" stroke="${OUTLINE}" stroke-opacity="0.45" stroke-width="0.5"/>`);
    }
    // 面向镜头的墙开一扇门
    if (w.kind === "front" && b.area < 120 && w.len > 6) {
      const mx = (w.a[0] + w.c[0]) / 2;
      const my = (w.a[1] + w.c[1]) / 2;
      body.push(`<path d="M${f1(mx - 1.6)} ${f1(my + b.h)}L${f1(mx - 1.6)} ${f1(my + b.h - 4.6)}L${f1(mx + 1.6)} ${f1(my + b.h - 4.6)}L${f1(mx + 1.6)} ${f1(my + b.h)}Z" fill="${OUTLINE}" fill-opacity="0.55"/>`);
      // 门头雨棚 + 门前一步台阶
      body.push(`<path d="M${f1(mx - 2.6)} ${f1(my + b.h - 4.6)}l2.6 -2.2l2.6 2.2z" fill="${roofC}" stroke="${OUTLINE}" stroke-opacity="0.5" stroke-width="0.4"/>`);
      body.push(`<path d="M${f1(mx - 2.2)} ${f1(my + b.h)}h4.4" stroke="#fff8ea" stroke-opacity="0.55" stroke-width="0.8"/>`);
    }
  }

  // 屋檐：屋顶往外探 1.1px，下面压一圈深色，楼就有厚度
  let ccx = b.cx;
  let ccy = b.cy;
  const eave = ring.map(([x, y]) => {
    const dx = x - ccx;
    const dy = y - ccy;
    const d = Math.hypot(dx, dy) || 1;
    return [x + (dx / d) * 1.1, y + (dy / d) * 1.1];
  });
  body.push(`<path d="${pathOf(eave)}" fill="${rgbCss(mix(roofC, [40, 26, 16], 0.34))}" stroke="none"/>`);
  body.push(`<path class="bd-roof" d="${pathOf(ring)}" fill="${rgbCss(roofC)}" stroke="${OUTLINE}" stroke-width="0.85" stroke-linejoin="round"/>`);
  if (b.area > 34) body.push(`<path d="${pathOf(ring)}" fill="url(#tiles)" stroke="none"/>`);

  // 屋脊：沿最长的那条边，凸多边形的楼才画
  const bb = bboxOf(ring);
  bdBoxes.push({ x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1 });
  const bboxArea = Math.max(1, (bb.x1 - bb.x0) * (bb.y1 - bb.y0));
  if (b.area > 60 && b.area / bboxArea > 0.66) {
    let best = null;
    for (let i = 0; i < ring.length - 1; i++) {
      const l = Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
      if (!best || l > best.l) best = { l, a: ring[i], b: ring[i + 1] };
    }
    if (best) {
      const ux = (best.b[0] - best.a[0]) / best.l;
      const uy = (best.b[1] - best.a[1]) / best.l;
      const half = best.l * 0.32;
      const x1 = ccx - ux * half;
      const y1 = ccy - uy * half;
      const x2 = ccx + ux * half;
      const y2 = ccy + uy * half;
      body.push(`<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="${rgbCss(mix(roofC, [60, 40, 26], 0.45))}" stroke-opacity="0.55" stroke-width="0.9" stroke-linecap="round"/>`);
      // 屋脊两侧一明一暗
      body.push(`<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="#fff6e6" stroke-opacity="0.28" stroke-width="0.6" stroke-linecap="round"/>`);
    }
  }

  // 屋顶上的小物件：水箱、空调、楼梯间
  if (b.area > 70) {
    const n = b.area > 150 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const hx = hash2(b.idx * 13 + i, meta.batch * 7 + i, 157);
      const hy = hash2(b.idx * 19 + i, meta.batch * 11 + i, 163);
      const ux = bb.x0 + 3 + hx * Math.max(1, bb.x1 - bb.x0 - 7);
      const uy = bb.y0 + 3 + hy * Math.max(1, bb.y1 - bb.y0 - 7);
      if (!pointInRing(ux, uy, ring)) continue;
      if (i === 0 && b.area > 200) {
        body.push(`<rect x="${f1(ux - 2.6)}" y="${f1(uy - 2.2)}" width="5.2" height="4.4" fill="${wallFill(paint, "front")}" stroke="${OUTLINE}" stroke-opacity="0.6" stroke-width="0.5"/>`);
      } else {
        body.push(`<rect class="bd-detail" x="${f1(ux - 1.7)}" y="${f1(uy - 1.4)}" width="3.4" height="2.8" fill="#8f7f6c" stroke="${OUTLINE}" stroke-opacity="0.5" stroke-width="0.45"/>`);
        body.push(`<rect x="${f1(ux - 1.7)}" y="${f1(uy - 1.4)}" width="3.4" height="1" fill="#f6efe0" fill-opacity="0.8"/>`);
      }
    }
  }

  // 外墙空调外机：小方块 + 阴影，近看有生活气
  if (b.area > 40 && b.h > 8) {
    const n = b.area > 120 ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const hx = hash2(b.idx * 29 + i, meta.batch * 13 + i, 181);
      const w0 = walls[Math.floor(hx * walls.length)];
      if (!w0) continue;
      const t = 0.2 + hx * 0.6;
      const ax = w0.a[0] + (w0.c[0] - w0.a[0]) * t;
      const ay = w0.a[1] + (w0.c[1] - w0.a[1]) * t + b.h * 0.45;
      body.push(`<rect x="${f1(ax - 1.1)}" y="${f1(ay - 1)}" width="2.2" height="2" fill="#c9bfae" stroke="${OUTLINE}" stroke-opacity="0.45" stroke-width="0.35"/>`);
      body.push(`<path d="M${f1(ax - 1.1)} ${f1(ay + 1)}h2.2" stroke="${OUTLINE}" stroke-opacity="0.3" stroke-width="0.35"/>`);
    }
  }

  // 屋顶受光边（西北侧）
  if (hl.length) body.push(`<path d="${hl.join("")}" fill="none" stroke="#fff8ea" stroke-opacity="0.5" stroke-width="0.9"/>`);
  body.push(`</g>`);
  bdItems.push({ y: b.maxY, b: meta.batch, v: body.join("") });
}

// 8.6 植被改成两张位图（楼后 / 楼前），SVG 里只留楼、地标和标签，节点数从 1.1 万降到 1 千
const vegImages = renderVegetation(
  veg.items.map((it) => ({ kind: it.kind, x: it.px, y: it.py, s: it.sc })),
  bdBoxes,
  Math.round(IW / SS),
  Math.round(IH / SS),
);
fs.writeFileSync(path.join(OUT_MAP, "veg-back.png"), vegImages.back);
fs.writeFileSync(path.join(OUT_MAP, "veg-front.png"), vegImages.front);
const vegKb = (f) => `${Math.round(fs.statSync(f).size / 1024)}KB`;
console.log(`植被位图：back ${vegKb(path.join(OUT_MAP, "veg-back.png"))} · front ${vegKb(path.join(OUT_MAP, "veg-front.png"))}`);
// 楼栋主体不再进交互 SVG：按批次栅格化成 PNG（缩放重光栅化的成本大头就是这 590 组楼+1770 条窗路径）
bdItems.sort((a, c) => a.y - c.y || a.b - c.b);
const worldFor = (batch) =>
  `<g id="bd-shadow">${shadowItems.filter((it) => it.b === batch).map((it) => it.v).join("")}</g><g id="world">${bdItems.filter((it) => it.b === batch).map((it) => it.v).join("")}</g>`;

// 地点算完后再补地标与文字标签，最后统一写出

// ───────────────────────── 地点 ─────────────────────────
const LANDMARKS = [
  { key: "south-gate", name: "南大门", tier: 1, sprite: "gate", blurb: "新生报到的第一站，校园的起点。" },
  { key: "mao-statue", name: "毛泽东像", tier: 1, sprite: "mao", blurb: "南大门进去第一眼就能看到的地标。" },
  { key: "einstein", name: "爱因斯坦广场", tier: 1, sprite: "einstein", blurb: "东边树荫下的石像，适合发呆。" },
  { key: "youth-park", name: "青年园", tier: 1, sprite: "ball", blurb: "园里的石雕被学生叫作“四年顶个球”。" },
  { key: "zuiwan", name: "醉晚亭", tier: 1, sprite: "pavilion", blurb: "青年园水边的亭子，傍晚风最好。", manual: [622, 668] },
  { key: "yujia-hill", name: "喻家山", tier: 1, sprite: "hill", blurb: "校园的后山，爬到顶能看东湖。" },
  { key: "yujia-lake", name: "喻家湖", tier: 1, sprite: "lake", blurb: "晚霞落进水面的时候最好看。" },
  { key: "library", name: "主校区图书馆", tier: 1, sprite: "library", blurb: "考试周最抢手的地方。" },
  { key: "museum", name: "校史馆", tier: 1, sprite: "museum", blurb: "校训“明德厚学，求是创新”就在这里。" },
  { key: "west12", name: "西十二楼", tier: 1, sprite: "west12", blurb: "西边最大的教学楼。" },
  { key: "east9", name: "东九教学楼", display: "东九楼", tier: 1, sprite: "east9", blurb: "东边上课的主战场。" },
  { key: "field", name: "中心操场", tier: 1, sprite: "track", blurb: "跑步、踢球、晒太阳。" },
  { key: "gym", name: "光谷体育馆", tier: 1, sprite: "gym", blurb: "大型赛事和演唱会都在这里。" },
  { key: "south1", name: "南一楼", tier: 1, sprite: "south1", blurb: "行政与办公大楼。" },
  { key: "yifu", name: "逸夫科技楼", tier: 1, sprite: "yifu", blurb: "邵逸夫先生捐建。" },
  { key: "pool", name: "游泳馆", tier: 2, sprite: "pool", blurb: "体测和泡在水里的下午。" },
  { key: "jijin", name: "集锦园", tier: 3, sprite: "jijin", blurb: "食堂。" },
  { key: "baijing", name: "百景园餐厅", tier: 3, sprite: "baijing", blurb: "食堂。" },
  { key: "qinyuan", name: "沁苑", tier: 2, sprite: "qinyuan", blurb: "宿舍区。" },
  { key: "yunyuan", name: "韵苑", tier: 2, sprite: "yunyuan", blurb: "宿舍区。" },
  { key: "zisong", name: "紫菘学生公寓", tier: 2, blurb: "宿舍区。" },
  { key: "monument", name: "建校纪念碑", tier: 1, sprite: "monument", blurb: "1952 年建校的纪念。" },
  { key: "hujiwei", name: "胡吉伟纪念碑", tier: 1, blurb: "见义勇为的校友。" },
  { key: "confucius", name: "孔子像", tier: 2, blurb: "人文社科楼前的石像。" },
  { key: "laozi", name: "老子像", tier: 2, blurb: "与孔子像隔路相望。" },
  { key: "south-plaza", name: "南大门广场", tier: 2, blurb: "拍毕业照的默认机位。" },
  { key: "yuanhu", name: "源湖", tier: 2, sprite: "yuanhu", blurb: "教学楼之间的小湖。" },
  { key: "hetang", name: "荷塘", tier: 2, sprite: "hetang", blurb: "夏天有荷花。" },
  { key: "east9-lake", name: "东九湖", tier: 2, sprite: "bridge", blurb: "东九楼旁边的湖。" },
  { key: "cuichi", name: "翠池", tier: 2, blurb: "林荫里的一池水。" },
  { key: "activity", name: "大学生活动中心", tier: 2, blurb: "社团活动聚集地。" },
  { key: "ne-gate", name: "东北门", tier: 3, blurb: "校门。" },
  { key: "nw-gate", name: "西北门", tier: 3, blurb: "校门。" },
  { key: "south2-gate", name: "南二门", tier: 3, blurb: "校门。" },
  { key: "south4-gate", name: "南四门", tier: 3, blurb: "校门。" },
];

const osmAreaByName = (name) =>
  [...water, ...park, ...forest].find((a) => a.name === name) || null;
const osmNodeByName = (name) =>
  [...collectTaggedNodes(osm, (t) => t.name === name)].find((n) => inCanvas(n.lon, n.lat)) || null;

/** 在多边形内部找一个点：优先质心，其次画布范围内离质心最近的内部点。输入为输出像素坐标。 */
function pointInside(ring) {
  let cx = 0;
  let cy = 0;
  for (const p of ring) {
    cx += p[0];
    cy += p[1];
  }
  cx /= ring.length;
  cy /= ring.length;
  const inCanvasPt = (x, y) => x >= 40 && y >= 40 && x <= WIDTH - 40 && y <= HEIGHT - 40;
  if (pointInRing(cx, cy, ring) && inCanvasPt(cx, cy)) return [cx, cy];
  const b = bboxOf(ring);
  const x0 = Math.max(b.x0, 40);
  const y0 = Math.max(b.y0, 40);
  const x1 = Math.min(b.x1, WIDTH - 40);
  const y1 = Math.min(b.y1, HEIGHT - 40);
  if (x1 > x0 && y1 > y0) {
    let best = null;
    let bd = Infinity;
    const N = 56;
    for (let k = 0; k < N; k++) {
      for (let j = 0; j < N; j++) {
        const x = x0 + ((x1 - x0) * (k + 0.5)) / N;
        const y = y0 + ((y1 - y0) * (j + 0.5)) / N;
        if (!pointInRing(x, y, ring)) continue;
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < bd) {
          bd = d;
          best = [x, y];
        }
      }
    }
    if (best) return best;
  }
  return [cx, cy];
}

const unres = [];
const places = [];
const usedNames = new Set();
for (const L of LANDMARKS) {
  let hit = null;
  if (L.manual) hit = { lng: LNG0 + (L.manual[0] * MPP) / KX, lat: LAT0 - (L.manual[1] * MPP) / KY, source: "manual" };
  const row = hit ? null : placeRows.find((r) => r.name === L.name);
  const bld = bd.find((b) => b.name === L.name);
  // 喻家山/山体类地标：永远锚在 OSM 山峰节点，绝不落到同名建筑质心上（用户截图抓到过 label 长在宿舍楼上）
  if (L.key === "yujia-hill") {
    // 用户确认：喻家山在"上面山那里"——山林山脊上，不是 OSM peak 节点（那个落在喻园宿舍区），也不是宿舍旁的草地。
    // 固定锚在山体林地中心 (terrain 像素 1150,330 → 114.41686,30.52176)，永不回退到建筑质心。
    hit = { lng: 114.41686, lat: 30.521759, source: "manual-hill" };
  } else if (row) {
    hit = { lng: row.lng, lat: row.lat, source: "places" };
  }
  else if (bld) {
    const [x, y] = pointInside(bld.ring);
    hit = { lng: LNG0 + (x * MPP) / KX, lat: LAT0 - (y * MPP) / KY, source: "building" };
  } else {
    const a = osmAreaByName(L.name);
    if (a) {
      const [x, y] = pointInside(toPx(a.outer, 1));
      hit = { lng: LNG0 + (x * MPP) / KX, lat: LAT0 - (y * MPP) / KY, source: "osm-area" };
    } else {
      const n = osmNodeByName(L.name);
      if (n) hit = { lng: n.lon, lat: n.lat, source: "osm-node" };
    }
  }
  if (!hit) {
    unres.push(L.name);
    continue;
  }
  const [x, y] = px(hit.lng, hit.lat);
  usedNames.add(L.name);
  places.push({
    id: L.key,
    name: L.display || L.name,
    tier: L.tier,
    blurb: L.blurb,
    category: "landmark",
    kind: "landmark",
    sprite: L.sprite || null,
    source: hit.source,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    lng: hit.lng,
    lat: hit.lat,
  });
}

// 有名字的楼栋：学院/教学楼全收，其余按 labelTier 收
const CAT_TIER = { college: 1, teaching: 1, dorm: 2, canteen: 3, sports: 3, public: 3, staff: 4, other: 4 };
const CAT_BLURB = {
  college: "院系大楼",
  teaching: "教学楼",
  dorm: "学生宿舍",
  canteen: "食堂",
  sports: "运动场地",
  public: "公共建筑",
  staff: "教职工区",
  other: "校园建筑",
};
// 与手工地标完全同位的重复楼（醉晚亭）：地标已覆盖，不再生成「醉晚亭·2」这种重复地点
const SKIP_PLACE_IDS = new Set(["way/103495743"]);
for (const b of bd) {
  // 用户要求：所有出现的建筑都必须可点开（不管是不是地标）。有名字的楼全部建 place；
  // 重名的楼用「名字·N」区分，保证每栋都有自己的卡片。
  if (!b.name || SKIP_PLACE_IDS.has(String(b.id))) continue;
  let name = b.name;
  if (usedNames.has(name)) {
    let n = 2;
    while (usedNames.has(`${name}·${n}`)) n += 1;
    name = `${name}·${n}`;
  }
  const [x, y] = pointInside(b.ring);
  usedNames.add(name);
  places.push({
    id: `b-${String(b.id).replace(/[^a-z0-9]+/gi, "-")}`,
    name,
    tier: CAT_TIER[b.cat] ?? 4,
    blurb: CAT_BLURB[b.cat] ?? "校园建筑",
    category: b.cat,
    kind: "building",
    sprite: null,
    source: "building",
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    lng: LNG0 + (x * MPP) / KX,
    lat: LAT0 - (y * MPP) / KY,
  });
}
places.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name, "zh"));

// 楼栋注册表：给服务端「未命名建筑命名」用（全部画出楼的中文名/坐标/类别）
const pidByBuildingReg = new Map(places.filter((p) => p.kind === "building").map((p) => [p.building, p]));
const registry = bd.map((b) => {
  const [x, y] = pointInside(b.ring);
  const lng = LNG0 + (x * MPP) / KX;
  const lat = LAT0 - (y * MPP) / KY;
  const pidRow = pidByBuildingReg.get(`b-${String(b.id).replace(/[^a-z0-9]+/gi, "-")}`);
  return {
    id: String(b.id),
    name: b.name || null,
    placeId: pidRow ? pidRow.id : null,
    cat: b.cat,
    batch: b.meta.batch,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    lng: Math.round(lng * 1e7) / 1e7,
    lat: Math.round(lat * 1e7) / 1e7,
  };
});
fs.writeFileSync(path.join(OUT_DATA, "buildings-registry.json"), JSON.stringify({ buildings: registry }, null, 1));

// ───────────────────────── 地标：和楼栋同一套 2.5D 画法，不贴图 ─────────────────────────
const INK = "#54402f";
const STONE = "#efe4cf";
const STONE_DARK = "#d3c2a8";
const WHITE_STONE = "#f4f0e6";
// 小物件统一按“底部中心”落在坐标上
const marksById = {
  "south-gate": "gate",
  "ne-gate": "gate-small",
  "nw-gate": "gate-small",
  "south2-gate": "gate-small",
  "south4-gate": "gate-small",
  "mao-statue": "statue",
  "einstein": "bust",
  "youth-park": "ball",
  "zuiwan": "pavilion",
  "monument": "obelisk",
  "hujiwei": "obelisk-small",
  "confucius": "statue-small",
  "laozi": "statue-small",
};
const markSvg = (kind, x, y) => {
  const K = 1.45;
  const X = (d) => f1(x + d * K);
  const Y = (d) => f1(y + d * K);
  const W = (d) => f1(d * K);
  const parts = [`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${W(7.6)}" ry="${W(2.2)}" fill="#3a2c1e" fill-opacity="0.17"/>`];
  const rect = (dx, dy, w, h, fill, sw = 0.55, op = 1) =>
    `<rect x="${X(dx)}" y="${Y(dy - h)}" width="${W(w)}" height="${W(h)}" fill="${fill}" fill-opacity="${op}" stroke="${INK}" stroke-width="${sw}"/>`;
  const line = (x1, y1, x2, y2, stroke = INK, sw = 0.5, op = 0.65) =>
    `<path d="M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-opacity="${op}" stroke-linecap="round"/>`;

  if (kind === "gate" || kind === "gate-small") {
    const big = kind === "gate";
    const k = big ? 1 : 0.6;
    const gap = big ? 9 : 5;
    const colW = 3.4 * k;
    const colH = 15 * k;
    // 三级台阶，前沿压一道亮线
    parts.push(rect(-(gap + colW * 2) / 2 - 1.8, 0, gap + colW * 2 + 3.6, 1.7, STONE_DARK, 0.5));
    parts.push(rect(-(gap + colW * 2) / 2 - 1.1, -1.7, gap + colW * 2 + 2.2, 1.3, STONE, 0.5));
    parts.push(line(-(gap + colW * 2) / 2 - 1.1, -1.7, (gap + colW * 2) / 2 + 1.1, -1.7, "#fffaf0", 0.55, 0.7));
    // 四根门柱：外侧两根、内侧两根，左亮右暗
    for (const dx of [-(gap + colW * 2) / 2 + 0.6, -(gap + colW * 2) / 2 + colW + 0.8, (gap + colW * 2) / 2 - colW - 0.6, (gap + colW * 2) / 2 - 0.6]) {
      const dark = dx > 0;
      parts.push(rect(dx - colW / 2, -3, colW, colH, dark ? STONE_DARK : STONE, 0.55));
      parts.push(line(dx - colW / 2 + 0.7, -3.4, dx - colW / 2 + 0.7, -3 - colH, "#fffaf0", 0.5, 0.55));
      // 柱头
      parts.push(rect(dx - colW / 2 - 0.5, -3 - colH, colW + 1, 1.4, dark ? "#c4b39a" : "#f6f0e3", 0.5));
      // 柱础
      parts.push(rect(dx - colW / 2 - 0.4, -3, colW + 0.8, 1.2, dark ? "#c4b39a" : "#f6f0e3", 0.5));
    }
    // 门洞：深色，能看到里面的树影
    parts.push(`<path d="M${X(-gap / 2 + 0.4)} ${Y(-3)}v-${W(colH * 0.82)}h${W(gap - 0.8)}v${W(colH * 0.82)}z" fill="#5d6b52" fill-opacity="0.62"/>`);
    parts.push(`<path d="M${X(-gap / 2 + 1.2)} ${Y(-3.4)}v-${W(colH * 0.7)}" stroke="#fff6df" stroke-opacity="0.35" stroke-width="0.8"/>`);
    // 横梁、檐口、瓦当
    const topY = -3 - colH;
    parts.push(rect(-(gap + colW * 2) / 2 - 1.2, topY - 1.2, gap + colW * 2 + 2.4, big ? 4.6 : 3.4, STONE, 0.6));
    parts.push(rect(-(gap + colW * 2) / 2 - 2.2, topY - 1.2 - (big ? 2.4 : 1.8), gap + colW * 2 + 4.4, big ? 2.4 : 1.8, STONE_DARK, 0.5));
    parts.push(line(-(gap + colW * 2) / 2 - 2.2, topY - 1.2 - (big ? 2.4 : 1.8), (gap + colW * 2) / 2 + 2.2, topY - 1.2 - (big ? 2.4 : 1.8), "#fffaf0", 0.7, 0.75));
    // 檐下的斗拱点
    for (let i = 0; i < 5; i++) {
      const dx = -(gap + colW * 2) / 2 - 0.6 + ((gap + colW * 2 + 1.2) / 4) * i;
      parts.push(rect(dx - 0.45, topY - 0.4, 0.9, 1.1, "#a58d6d", 0.3));
    }
    if (big) {
      // 校名牌匾与两侧灯笼
      parts.push(rect(-4.8, topY - 0.4, 9.6, 3.6, "#8e4630", 0.5));
      parts.push(line(-4.2, topY - 2.2, 4.2, topY - 2.2, "#f0cf94", 0.45, 0.9));
      for (const dx of [-7.4, 7.4]) {
        parts.push(`<circle cx="${X(dx)}" cy="${Y(topY - 3.6)}" r="${W(1.1)}" fill="#d35f4a" stroke="${INK}" stroke-width="0.45"/>`);
        parts.push(line(dx, topY - 2.6, dx, topY - 4.8, INK, 0.4, 0.5));
      }
    }
  } else if (kind === "statue") {
    // 毛泽东像：三层红褐花岗岩台阶 + 白色大理石立像，右手高举
    parts.push(rect(-7, 0, 14, 1.7, "#9e5741", 0.55));
    parts.push(rect(-5.9, -1.7, 11.8, 1.5, "#b2664c", 0.5));
    parts.push(rect(-4.9, -3.2, 9.8, 1.4, "#c47a5d", 0.5));
    parts.push(line(-4.9, -3.2, 4.9, -3.2, "#f0c6a8", 0.5, 0.6));
    // 双腿（大衣下摆分叉）
    parts.push(`<path d="M${X(-2.4)} ${Y(-3.2)}l${W(0.5)} -${W(4.6)}h${W(1.5)}l${W(0.3)} ${W(4.6)}z" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(`<path d="M${X(0.4)} ${Y(-3.2)}l${W(0.3)} -${W(4.6)}h${W(1.5)}l${W(0.5)} ${W(4.6)}z" fill="#e4ddd0" stroke="${INK}" stroke-width="0.5"/>`);
    // 大衣：肩线、衣襟、下摆
    parts.push(`<path d="M${X(-2.9)} ${Y(-7.4)}l${W(0.9)} -${W(4.4)}h${W(4)}l${W(0.9)} ${W(4.4)}l-${W(0.6)} ${W(4.2)}h-${W(4.6)}z" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(line(-0.2, -11.8, -0.2, -3.4, "#b9b0a0", 0.45, 0.7));
    parts.push(line(-2.5, -8.4, 1.9, -8.4, "#fffdf6", 0.5, 0.55));
    // 左臂自然下垂，右臂高举
    parts.push(`<path d="M${X(-2.9)} ${Y(-11.4)}l-${W(0.6)} ${W(3.6)}" stroke="${WHITE_STONE}" stroke-width="${W(1.5)}" stroke-linecap="round" fill="none"/>`);
    parts.push(`<path d="M${X(1.9)} ${Y(-11.6)}l${W(3.2)} -${W(3.2)}" stroke="${WHITE_STONE}" stroke-width="${W(1.5)}" stroke-linecap="round" fill="none"/>`);
    parts.push(`<circle cx="${X(5.4)}" cy="${Y(-15.2)}" r="${W(0.95)}" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.4"/>`);
    // 头、发、衣领
    parts.push(`<circle cx="${X(-0.3)}" cy="${Y(-16.1)}" r="${W(2.2)}" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(`<path d="M${X(-2.4)} ${Y(-16.4)}a${W(2.2)} ${W(2.2)} 0 0 1 ${W(4.4)} 0" fill="none" stroke="#cfc7b8" stroke-width="0.6"/>`);
    parts.push(`<path d="M${X(-1.6)} ${Y(-17.2)}a${W(2.2)} ${W(2.2)} 0 0 1 ${W(1.7)} -${W(0.7)}" fill="none" stroke="#fffdf6" stroke-opacity="0.85" stroke-width="0.5"/>`);
  } else if (kind === "statue-small") {
    // 孔子 / 老子：袍服立像，双手在胸前交叠
    parts.push(rect(-4.4, 0, 8.8, 1.4, "#c9bda8", 0.5));
    parts.push(rect(-3.6, -1.4, 7.2, 1.2, "#d9cebb", 0.45));
    parts.push(`<path d="M${X(-2.4)} ${Y(-2.6)}c${W(0.2)} -${W(3.4)} ${W(1)} -${W(5.4)} ${W(2.4)} -${W(5.4)}s${W(2.2)} ${W(2)} ${W(2.4)} ${W(5.4)}z" fill="${STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(line(-1.2, -7.6, -1.4, -2.8, "#b8ab95", 0.45, 0.7));
    parts.push(line(1.1, -7.6, 1.3, -2.8, "#b8ab95", 0.45, 0.7));
    // 袖子
    parts.push(`<path d="M${X(-2.3)} ${Y(-7)}c-${W(0.8)} ${W(1.4)} -${W(0.6)} ${W(2.6)} ${W(0.5)} ${W(3.1)}" fill="none" stroke="${STONE}" stroke-width="${W(1.1)}" stroke-linecap="round"/>`);
    parts.push(`<path d="M${X(2.3)} ${Y(-7)}c${W(0.8)} ${W(1.4)} ${W(0.6)} ${W(2.6)} -${W(0.5)} ${W(3.1)}" fill="none" stroke="${STONE}" stroke-width="${W(1.1)}" stroke-linecap="round"/>`);
    // 头 + 冠 + 须
    parts.push(`<circle cx="${X(0)}" cy="${Y(-10.2)}" r="${W(1.6)}" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(rect(-1.5, -11.8, 3, 0.9, "#8f7a5e", 0.4));
    parts.push(`<path d="M${X(-0.7)} ${Y(-9.2)}v${W(1.5)}" stroke="#e6e0d4" stroke-width="${W(0.9)}" stroke-linecap="round"/>`);
  } else if (kind === "bust") {
    parts.push(rect(-4.6, 0, 9.2, 1.8, "#c9bda8", 0.55));
    parts.push(rect(-3.8, -1.8, 7.6, 1.4, "#d9cebb", 0.5));
    parts.push(line(-2.6, -2.5, 2.6, -2.5, "#8e7a5c", 0.5, 0.55));
    // 肩与胸
    parts.push(`<path d="M${X(-3.4)} ${Y(-3.2)}c${W(0.4)} -${W(2.2)} ${W(1.7)} -${W(3)} ${W(3.4)} -${W(3)}s${W(3)} ${W(0.8)} ${W(3.4)} ${W(3)}z" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    // 脖子 + 头
    parts.push(rect(-0.7, -5.6, 1.4, 1.6, "#e6dfd2", 0.4));
    parts.push(`<circle cx="${X(0)}" cy="${Y(-8.4)}" r="${W(2.1)}" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    // 蓬松的头发
    parts.push(`<path d="M${X(-2.2)} ${Y(-8.6)}c-${W(0.3)} -${W(1.8)} ${W(1)} -${W(2.6)} ${W(2.2)} -${W(2.6)}s${W(2.5)} ${W(0.8)} ${W(2.2)} ${W(2.6)}" fill="#dcd5c7" stroke="${INK}" stroke-width="0.4"/>`);
    parts.push(line(-0.9, -8.8, 0.7, -8.8, "#8f7f68", 0.5, 0.5));
  } else if (kind === "ball") {
    // 四年顶个球
    parts.push(`<ellipse cx="${f1(x)}" cy="${Y(-1.1)}" rx="${W(7.2)}" ry="${W(2.3)}" fill="#cdbfa6" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(`<ellipse cx="${f1(x)}" cy="${Y(-2.2)}" rx="${W(6)}" ry="${W(1.7)}" fill="${STONE}" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(line(-5.6, -2.2, 5.6, -2.2, "#fffaf0", 0.5, 0.6));
    // 四棱锥：亮面 / 暗面 / 侧棱
    parts.push(`<path d="M${X(-5)} ${Y(-2.5)}L${X(0)} ${Y(-12.6)}l${W(5)} ${W(10.1)}z" fill="${STONE}" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(`<path d="M${X(0)} ${Y(-12.6)}l${W(5)} ${W(10.1)}h-${W(5)}z" fill="#d6c4a6" stroke="${INK}" stroke-width="0.45"/>`);
    parts.push(line(0, -12.6, 0, -2.5, "#a58d6d", 0.45, 0.6));
    // 顶球
    parts.push(`<circle cx="${f1(x)}" cy="${Y(-14.6)}" r="${W(3)}" fill="${WHITE_STONE}" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(`<path d="M${X(-2.1)} ${Y(-15.6)}a${W(3)} ${W(3)} 0 0 1 ${W(2.3)} -${W(1.2)}" fill="none" stroke="#fffdf6" stroke-width="0.55"/>`);
    parts.push(`<path d="M${X(-2.4)} ${Y(-13.2)}a${W(3)} ${W(3)} 0 0 0 ${W(4.4)} ${W(0.3)}" fill="none" stroke="#b8a992" stroke-width="0.45"/>`);
  } else if (kind === "obelisk" || kind === "obelisk-small") {
    const k = kind === "obelisk" ? 1 : 0.58;
    parts.push(rect(-4.4 * k, 0, 8.8 * k, 1.6 * k, "#c3b49c", 0.55));
    parts.push(rect(-3.6 * k, -1.6 * k, 7.2 * k, 1.4 * k, STONE_DARK, 0.5));
    parts.push(rect(-2.9 * k, -3 * k, 5.8 * k, 1.2 * k, STONE, 0.5));
    // 碑身：下宽上窄，正面刻字
    parts.push(`<path d="M${X(-2.1 * k)} ${Y(-4.2 * k)}l${W(0.7 * k)} -${W(9.6 * k)}h${W(2.8 * k)}l${W(0.7 * k)} ${W(9.6 * k)}z" fill="${STONE}" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(`<path d="M${X(0.2 * k)} ${Y(-13.8 * k)}h${W(1.4 * k)}l${W(0.7 * k)} ${W(9.6 * k)}h-${W(2.1 * k)}z" fill="#dccdb4" fill-opacity="0.9"/>`);
    for (let i = 0; i < 4; i++) parts.push(line(-1.3 * k, (-5.2 - i * 1.7) * k, 1.3 * k, (-5.2 - i * 1.7) * k, "#7d6b52", 0.42, 0.55));
    // 碑顶
    parts.push(`<path d="M${X(-1.4 * k)} ${Y(-13.8 * k)}l${W(1.4 * k)} -${W(1.2 * k)}l${W(1.4 * k)} ${W(1.2 * k)}z" fill="${STONE_DARK}" stroke="${INK}" stroke-width="0.45"/>`);
    parts.push(line(-1.4 * k, -13.8 * k, 1.4 * k, -13.8 * k, "#fffaf0", 0.45, 0.6));
  } else if (kind === "pavilion") {
    // 醉晚亭：石台 + 四柱 + 双层翘檐 + 宝顶
    parts.push(rect(-6.4, 0, 12.8, 1.6, "#c3b49c", 0.55));
    parts.push(rect(-5.6, -1.6, 11.2, 1.3, STONE_DARK, 0.5));
    parts.push(line(-5.6, -1.6, 5.6, -1.6, "#fffaf0", 0.5, 0.6));
    // 栏杆
    for (let i = 0; i < 8; i++) {
      const dx = -4.8 + i * 1.35;
      parts.push(line(dx, -1.7, dx, -3.2, "#a58d6d", 0.4, 0.7));
    }
    parts.push(line(-4.9, -3.2, 4.9, -3.2, "#a58d6d", 0.5, 0.75));
    // 四根红柱
    for (const dx of [-4.2, -1.4, 1.4, 4.2]) {
      parts.push(rect(dx - 0.55, -3.2, 1.1, 8.6, "#a34f3b", 0.45));
      parts.push(line(dx - 0.35, -3.5, dx - 0.35, -11.6, "#c9715a", 0.4, 0.6));
    }
    // 亭内长凳
    parts.push(rect(-3.4, -4.4, 6.8, 1.1, "#c9a06a", 0.4));
    // 下层檐：向两侧起翘
    parts.push(`<path d="M${X(-7.2)} ${Y(-12.2)}q${W(2.4)} -${W(1.4)} ${W(4.2)} -${W(1.4)}h${W(6)}q${W(1.8)} 0 ${W(4.2)} ${W(1.4)}l-${W(2)} -${W(2.4)}h-${W(10.4)}z" fill="#4f6f5e" stroke="${INK}" stroke-width="0.55"/>`);
    parts.push(`<path d="M${X(-7.2)} ${Y(-12.2)}q${W(2.4)} -${W(1.4)} ${W(4.2)} -${W(1.4)}" fill="none" stroke="#7fa08a" stroke-width="0.6"/>`);
    // 上层檐
    parts.push(`<path d="M${X(-4.6)} ${Y(-15.4)}q${W(1.8)} -${W(1.2)} ${W(3.2)} -${W(1.2)}h${W(2.8)}q${W(1.4)} 0 ${W(3.2)} ${W(1.2)}l-${W(1.6)} -${W(2.2)}h-${W(5.8)}z" fill="#42604f" stroke="${INK}" stroke-width="0.5"/>`);
    parts.push(`<path d="M${X(-4.6)} ${Y(-15.4)}q${W(1.8)} -${W(1.2)} ${W(3.2)} -${W(1.2)}" fill="none" stroke="#7fa08a" stroke-width="0.55"/>`);
    // 梁与宝顶
    parts.push(rect(-4.4, -13.6, 8.8, 1, "#8e6a4c", 0.4));
    parts.push(`<circle cx="${f1(x)}" cy="${Y(-18.2)}" r="${W(1.1)}" fill="#d8b26a" stroke="${INK}" stroke-width="0.45"/>`);
    parts.push(line(0, -17.2, 0, -19.4, INK, 0.45, 0.7));
  }
  return parts.join("");
};
// 云雾素材：边界外铺几团生成好的雾，慢慢漂
const fbbRaw = boundRing.reduce((a, p) => ({ x0: Math.min(a.x0, p[0]), y0: Math.min(a.y0, p[1]), x1: Math.max(a.x1, p[0]), y1: Math.max(a.y1, p[1]) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
const fbb = { x0: fbbRaw.x0 / SS, y0: fbbRaw.y0 / SS, x1: fbbRaw.x1 / SS, y1: fbbRaw.y1 / SS };
// 用户要求：云雾只允许在校园四周（边界 bbox 之外），校园上方不许压云
const CLEAR = 30; // bbox 外扩余量
const fogBanks = [
  [Math.max(10, fbb.x0 - 60), fbb.y0 - 230, 640, 200, "cloud-1", 0],  // 北界外
  [fbb.x1 - 500, fbb.y0 - 210, 560, 180, "cloud-2", 1],               // 东北界外
  [Math.max(10, fbb.x0 - 20), fbb.y1 + 40, 520, 240, "cloud-2", 0],   // 南界外
  [fbb.x1 - 460, fbb.y1 + 50, 590, 260, "cloud-1", 1],                // 东南界外
].filter(([, y, , h]) => y + h <= fbb.y0 - CLEAR || y >= fbb.y1 + CLEAR);
svg.push(`<g id="fog-banks">`);
for (const [x, y, w, h, k, d] of fogBanks) {
  svg.push(`<g class="fog-drift${d ? " b" : ""}"><image href="/game/assets/fog/${k}.png" x="${f1(x)}" y="${f1(y)}" width="${w}" height="${h}" preserveAspectRatio="none"/></g>`);
}
svg.push(`</g>`);

svg.push(`<g id="bd-marks">`);
for (const p of places) {
  const kind = marksById[p.id];
  if (!kind) continue;
  svg.push(`<g class="bd-mark" data-id="${p.id}" data-cx="${f1(p.x)}" data-cy="${f1(p.y)}">${markSvg(kind, p.x, p.y)}</g>`);
}
svg.push(`</g>`);

// ───────────────────────── 每栋楼的点击热区（用户要求：点楼本身打开卡片，不是点文字） ─────────────────────────
// 用 place id 反查楼栋环：有名字的楼 = b-xxx，直接把整个轮廓变成不可见命中区
const pidByBuilding = new Map();
for (const p of places) {
  if (p.kind !== "building") continue;
  const bid = p.id.slice(2).replace(/-/g, "/");
  pidByBuilding.set(bid, p.id);
}
svg.push(`<g id="bd-hits">`);
let hitCount = 0;
let unnamedHits = 0;
for (const b of bd) {
  const pts = b.ring.slice(0, -1).map(([x, y]) => `${f1(x)},${f1(y)}`).join(" ");
  const pid = pidByBuilding.get(String(b.id).replace(/[^a-z0-9]+/gi, "/"));
  if (pid) {
    svg.push(`<polygon data-footprint="${pid}" points="${pts}"/>`);
    hitCount++;
  } else {
    // 未命名建筑：开发者模式可点击命名（普通用户模式下 CSS 禁掉指针）
    svg.push(`<polygon class="hit-un" data-bid="${b.id}" points="${pts}"/>`);
    unnamedHits++;
  }
}
console.log(`  楼栋点击热区：${hitCount} 个（未命名可命名 ${unnamedHits} 个）`);
svg.push(`</g>`);

// ───────────────────────── 地标点击热区（延续新分支的 landmark-footprints） ─────────────────────────
// 每个地标一个不可见命中区：点楼、点湖、点山都能打开地点卡，选中时高亮轮廓
const FOOTPRINT_R = {
  "yujia-lake": [62, 26],
  "east9-lake": [34, 15],
  "yuanhu": [26, 12],
  "hetang": [22, 10],
  "cuichi": [16, 8],
  "yujia-hill": [44, 22],
  "youth-park": [36, 20],
  "einstein": [30, 16],
  "south-plaza": [24, 12],
  "field": [46, 28],
  "qinyuan": [30, 16],
  "yunyuan": [30, 16],
  "zisong": [30, 16],
};
svg.push(`<g id="footprints">`);
for (const p of places) {
  if (p.kind !== "landmark") continue;
  const [rx, ry] = FOOTPRINT_R[p.id] ?? (p.tier <= 1 ? [24, 12] : [18, 9]);
  svg.push(`<ellipse data-footprint="${p.id}" cx="${f1(p.x)}" cy="${f1(p.y)}" rx="${rx}" ry="${ry}"/>`);
}
svg.push(`</g>`);

// ───────────────────────── 文字标签：按缩放等级出现，压缩时只留一个群组名 ─────────────────────────
const FEAT_LABELS = new Set(["library", "yujia-lake", "south-gate", "field", "yujia-hill"]);
svg.push(`<g id="bd-labels" font-family="'PingFang SC','Hiragino Sans GB','Noto Sans SC',system-ui,sans-serif" font-size="8.6" text-anchor="middle" paint-order="stroke">`);
const labelBoxes = [];
let labelCount = 0;
const labels = places
  .filter((p) => !(p.kind === "building" && p.category === "dorm" && p.tier !== 1))
  .filter((p) => !(p.tier === 3 && p.kind === "building" && p.name.length >= 7))
  .slice()
  .sort((a, b) => a.tier - b.tier || a.name.length - b.name.length);

// 群组名只写一次：宿舍/教职工区这类成片楼（东二区·N、高层小区N栋、喻园1#、紫菘公寓10栋…）
// 按「去掉尾部编号」的前缀聚簇，≥3 栋就在簇心写一个群组名，成员楼不再单独出字（用户明确要求）。
// 注意：只能去掉【结尾】的编号——东二区·34 的群组名是 东二区，不能把名字中间的「二」也当编号吃掉变成 东区。
const baseOf = (name) =>
  name
    .replace(/[·・.。\s]+$/g, "")
    .replace(/(栋|号楼|单元|座|楼|号|幢)$/g, "")
    .replace(/[/#]/g, "")
    .replace(/[·・.。\s]+$/g, "")
    .replace(/[0-9一二三四五六七八九十百]+$/g, "")
    .replace(/[·・.。\s]+$/g, "");
const placeByName = new Map(places.map((p) => [p.name, p]));
const labelBase = new Map(); // place.id -> 群组名（仅当群组真正聚簇时才写入）
const clusterByBase = new Map();
for (const p of labels) {
  if (p.kind !== "building" || (p.category !== "dorm" && p.category !== "staff")) continue;
  const base = baseOf(p.name);
  if (!base || base === p.name || base.length < 2) continue;
  const arr = clusterByBase.get(base) ?? [];
  arr.push(p);
  clusterByBase.set(base, arr);
}
const clusterLabels = [];
for (const [base, arr] of clusterByBase) {
  if (arr.length < 3) continue;
  for (const p of arr) labelBase.set(p.id, base);
  // 已有地点就叫这个名字（比如东二区·N 里有一栋就叫 东二区）：它的标签就是群组名，不再重复写一个
  if (!placeByName.has(base)) {
    clusterLabels.push({
      name: base,
      x: arr.reduce((s, p) => s + p.x, 0) / arr.length,
      y: arr.reduce((s, p) => s + p.y, 0) / arr.length,
      lvl: 2,
    });
  }
}
if (clusterLabels.length) console.log(`  群组标签：${clusterLabels.map((c) => c.name).join("、")}（成员楼不再单独出字）`);
for (const p of labels) {
  if (labelBase.has(p.id)) continue;
  const lvl = p.tier <= 1 ? 1 : p.tier === 2 ? 2 : 3;
  const kind = marksById[p.id];
  const tall = kind === "gate" || kind === "statue" || kind === "pavilion";
  const mid = kind === "ball" || kind === "obelisk" || kind === "bust";
  const y = kind ? p.y - (tall ? 24 : mid ? 17 : 12) : p.y + 2.6;
  const w = Math.min(78, p.name.length * 8.4 + 5);
  const box = { x0: p.x - w / 2, x1: p.x + w / 2, y0: y - 7, y1: y + 3.6 };
  if (labelBoxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
  labelBoxes.push(box);
  labelCount++;
  svg.push(
    `<text class="lbl${FEAT_LABELS.has(p.id) ? " feat" : ""}" data-pid="${p.id}" data-lvl="${lvl}" data-cx="${f1(p.x)}" data-cy="${f1(y)}" x="${f1(p.x)}" y="${f1(y)}" fill="#3d2f24" stroke="#fff6e6" stroke-width="2.6" stroke-opacity="0.9">${p.name.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`,
  );
}
for (const c of clusterLabels) {
  const y = c.y + 2.6;
  const w = Math.min(78, c.name.length * 8.4 + 5);
  if (labelBoxes.some((b) => c.x - w / 2 < b.x1 && c.x + w / 2 > b.x0 && y - 7 < b.y1 && y + 3.6 > b.y0)) continue;
  labelBoxes.push({ x0: c.x - w / 2, x1: c.x + w / 2, y0: y - 7, y1: y + 3.6 });
  labelCount++;
  svg.push(
    `<text class="lbl lbl-cluster" data-lvl="${c.lvl}" data-cx="${f1(c.x)}" data-cy="${f1(y)}" x="${f1(c.x)}" y="${f1(y)}" fill="#3d2f24" stroke="#fff6e6" stroke-width="2.6" stroke-opacity="0.9">${c.name.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`,
  );
}
svg.push(`</g>`);
svg.push(`</svg>`);
fs.writeFileSync(path.join(OUT_MAP, "buildings.svg"), svg.join("\n"));

// ───────────────────────── 楼栋按批次栅格化（rsvg-convert；缺失时回退：主体留在上面的 SVG） ─────────────────────────
const { execFileSync } = await import("node:child_process");
const RASTER = [0, 1, 2, 3];
const svgHeader = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}"><defs><pattern id="tiles" width="6" height="3.4" patternUnits="userSpaceOnUse"><rect width="6" height="3.4" fill="none"/><rect y="3" width="6" height="0.6" fill="#4a3526" fill-opacity="0.16"/></pattern></defs>`;
const rasterRoot = path.join(OUT_MAP, "raster-src");
fs.mkdirSync(rasterRoot, { recursive: true });
let rastered = 0;
try {
  for (const batch of RASTER) {
    const src = `${svgHeader}${worldFor(batch)}</svg>`;
    const srcPath = path.join(rasterRoot, `bd-b${batch}.svg`);
    fs.writeFileSync(srcPath, src);
    const outPath = path.join(OUT_MAP, `bd-b${batch}.png`);
    execFileSync("rsvg-convert", ["-w", String(IW), "-h", String(IH), "-o", outPath, srcPath], { stdio: "pipe" });
    rastered++;
  }
  fs.rmSync(rasterRoot, { recursive: true, force: true });
} catch (err) {
  console.log(`  rsvg-convert 不可用（${err.message.split("\n")[0]}），楼栋主体保留在 buildings.svg（缩放帧率会低）`);
  for (const batch of RASTER) {
    const f = path.join(OUT_MAP, `bd-b${batch}.png`);
    if (fs.existsSync(f)) fs.rmSync(f);
  }
  svg.splice(svg.length - 1, 0, worldFor(0) + worldFor(1) + worldFor(2) + worldFor(3));
  fs.writeFileSync(path.join(OUT_MAP, "buildings.svg"), svg.join("\n"));
}
if (rastered === 4) console.log(`楼栋位图：${RASTER.map((b) => vegKb(path.join(OUT_MAP, `bd-b${b}.png`))).join(" · ")}`);

fs.writeFileSync(path.join(OUT_DATA, "places.json"), JSON.stringify({ places }, null, 1));
fs.writeFileSync(
  path.join(OUT_DATA, "map-meta.json"),
  JSON.stringify(
    {
      width: WIDTH,
      height: HEIGHT,
      metersPerPixel: MPP,
      origin: { lng: LNG0, lat: LAT0 },
      kx: KX / MPP,
      ky: KY / MPP,
      view: boundary.view,
      terrain: "terrain.png",
      buildings: "buildings.svg",
      generatedAt: new Date().toISOString(),
    },
    null,
    1,
  ),
);

// ───────────────────────── 报告 ─────────────────────────
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)}KB`;
console.log(`画布 ${WIDTH}×${HEIGHT}（内部 ${IW}×${IH}）· ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`地形：${kb(path.join(OUT_MAP, "terrain.png"))} · 水体 ${water.length} · 林地 ${forest.length} · 公园 ${park.length} · 球场 ${pitch.length} · 山峰 ${peaks.length} · 道路 ${roads.length} · 树 ${treeCount} · 灌木 ${veg.counts.shrubs} · 花草 ${veg.counts.flowers} · 草丛 ${veg.counts.grass}`);
console.log(`楼栋：${kb(path.join(OUT_MAP, "buildings.svg"))} · ${bd.length} 个 · 批次 ${batchCount.join("/")} · 跳过超大面 ${skippedBig}`);
console.log(`地点：${places.length} 个（地标 ${places.filter((p) => p.kind === "landmark").length}）${unres.length ? ` · 未解析：${unres.join("、")}` : ""}`);
