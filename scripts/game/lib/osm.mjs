// 极简 OSM XML 解析：只取渲染地图需要的部分（节点坐标、带标签的 way、multipolygon 关系）。
// 无第三方依赖，node 直接可跑。数据源：campus/osm.xml.gz（校园离线快照）。
import fs from "node:fs";
import zlib from "node:zlib";

const attr = (s, k) => {
  const m = s.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`));
  return m ? m[1] : undefined;
};

const parseTags = (body) => {
  const tags = {};
  for (const t of body.matchAll(/<tag k="([^"]+)" v="([^"]*)"\s*\/>/g)) tags[t[1]] = t[2];
  return tags;
};

/** 读入并解析 OSM 快照。返回 { nodes, ways, relations }。 */
export function readOsm(file) {
  const xml = zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");

  const nodes = new Map();
  // 自闭合节点和带标签的节点分开匹配，避免一个正则把后续节点吞掉。
  for (const m of xml.matchAll(/<node ([^>]*?)\/>/g)) {
    const a = m[1];
    nodes.set(attr(a, "id"), { lat: +attr(a, "lat"), lon: +attr(a, "lon"), tags: {} });
  }
  for (const m of xml.matchAll(/<node ([^>]*?)>([\s\S]*?)<\/node>/g)) {
    const a = m[1];
    nodes.set(attr(a, "id"), { lat: +attr(a, "lat"), lon: +attr(a, "lon"), tags: parseTags(m[2]) });
  }

  const ways = [];
  for (const m of xml.matchAll(/<way ([^>]*?)>([\s\S]*?)<\/way>/g)) {
    const body = m[2];
    ways.push({
      id: attr(m[1], "id"),
      tags: parseTags(body),
      refs: [...body.matchAll(/<nd ref="(\d+)"\s*\/>/g)].map((x) => x[1]),
    });
  }

  const relations = [];
  for (const m of xml.matchAll(/<relation ([^>]*?)>([\s\S]*?)<\/relation>/g)) {
    const body = m[2];
    relations.push({
      id: attr(m[1], "id"),
      tags: parseTags(body),
      members: [...body.matchAll(/<member ([^>]*?)\/>/g)].map((x) => ({
        type: attr(x[1], "type"),
        ref: attr(x[1], "ref"),
        role: attr(x[1], "role") || "",
      })),
    });
  }

  return { nodes, ways, relations };
}

/** way 的坐标串（[lon,lat]）。缺节点时返回 null。 */
export function wayCoords(way, nodes) {
  const out = [];
  for (const ref of way.refs) {
    const n = nodes.get(ref);
    if (!n) return null;
    out.push([n.lon, n.lat]);
  }
  return out;
}

const isClosed = (c) => c.length > 3 && c[0][0] === c[c.length - 1][0] && c[0][1] === c[c.length - 1][1];

/** 把 way 的坐标串接成闭合环（用于 multipolygon 的 outer/inner 拼装）。 */
function stitch(parts) {
  const rings = [];
  const pool = parts.map((p) => p.slice());
  while (pool.length) {
    let cur = pool.shift();
    let grew = true;
    while (!isClosed(cur) && grew) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const head = cur[0];
        const tail = cur[cur.length - 1];
        if (p[0][0] === tail[0] && p[0][1] === tail[1]) {
          cur = cur.concat(p.slice(1));
        } else if (p[p.length - 1][0] === tail[0] && p[p.length - 1][1] === tail[1]) {
          cur = cur.concat(p.slice(0, -1).reverse());
        } else if (p[p.length - 1][0] === head[0] && p[p.length - 1][1] === head[1]) {
          cur = p.slice(0, -1).concat(cur);
        } else if (p[0][0] === head[0] && p[0][1] === head[1]) {
          cur = p.slice(1).reverse().concat(cur);
        } else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    rings.push(cur);
  }
  return rings;
}

/**
 * 取出一类面要素：闭合 way + multipolygon 关系。
 * 返回 [{ id, name, tags, outer: [[lon,lat]], holes: [[[lon,lat]]] }]
 */
export function collectAreas(osm, predicate) {
  const { nodes, ways, relations } = osm;
  const wayById = new Map(ways.map((w) => [w.id, w]));
  const out = [];

  for (const w of ways) {
    if (!predicate(w.tags)) continue;
    const c = wayCoords(w, nodes);
    if (!c || !isClosed(c)) continue;
    out.push({ id: `way/${w.id}`, name: w.tags.name || "", tags: w.tags, outer: c, holes: [] });
  }

  for (const r of relations) {
    if (r.tags.type !== "multipolygon" || !predicate(r.tags)) continue;
    const outerParts = [];
    const innerParts = [];
    for (const m of r.members) {
      if (m.type !== "way") continue;
      const w = wayById.get(m.ref);
      if (!w) continue;
      const c = wayCoords(w, nodes);
      if (!c) continue;
      (m.role === "inner" ? innerParts : outerParts).push(c);
    }
    const outers = stitch(outerParts);
    const inners = stitch(innerParts);
    outers.forEach((o, i) => {
      // 洞按质心归属到外环，简化处理（校园范围内够用）。
      const cx = o.reduce((s, p) => s + p[0], 0) / o.length;
      const cy = o.reduce((s, p) => s + p[1], 0) / o.length;
      const holes = inners.filter((h) => {
        const hx = h.reduce((s, p) => s + p[0], 0) / h.length;
        const hy = h.reduce((s, p) => s + p[1], 0) / h.length;
        return Math.abs(hx - cx) < 0.02 && Math.abs(hy - cy) < 0.02;
      });
      out.push({ id: `relation/${r.id}${outers.length > 1 ? `#${i}` : ""}`, name: r.tags.name || "", tags: r.tags, outer: o, holes });
    });
  }
  return out;
}

/** 取出线要素（道路等）：[{ id, tags, coords }] */
export function collectLines(osm, predicate) {
  const out = [];
  for (const w of osm.ways) {
    if (!predicate(w.tags)) continue;
    const c = wayCoords(w, osm.nodes);
    if (!c || c.length < 2) continue;
    out.push({ id: `way/${w.id}`, tags: w.tags, coords: c });
  }
  return out;
}

/** 带标签的节点（山峰、入口等）：[{ id, tags, lon, lat }] */
export function collectTaggedNodes(osm, predicate) {
  const out = [];
  for (const [id, n] of osm.nodes) {
    if (!n.tags || !Object.keys(n.tags).length || !predicate(n.tags)) continue;
    out.push({ id: `node/${id}`, tags: n.tags, lon: n.lon, lat: n.lat });
  }
  return out;
}
