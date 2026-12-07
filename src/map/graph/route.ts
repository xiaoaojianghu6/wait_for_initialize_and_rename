/**
 * 路网寻路：最近节点吸附 + A*。
 *
 * 图数据来自 campus/graph.json，由 scripts/build-campus.ts 从 OSM 生成。
 */

export type Graph = {
  bbox: [number, number, number, number];
  nodes: [number, number][];
  /** [a, b, 米, flags, campus]。flags=1 是台阶；campus=1 表示两端都在校园内 */
  edges: [number, number, number, number, number][];
};

export type RouteResult = {
  /** 途经节点下标序列 */
  path: number[];
  /** 路线坐标 [lng, lat][]，可直接画到地图上 */
  coords: [number, number][];
  meters: number;
  /** 按步行速度估算的分钟数 */
  minutes: number;
  /** 起点被吸附到路网时偏了多少米 */
  snapFrom: number;
  /** 终点被吸附到路网时偏了多少米 */
  snapTo: number;
};

const EARTH_R = 6371000;

export function haversine(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(s));
}

/** 步行速度，米每秒。校园里正常走约 1.3。 */
export const WALK_SPEED = 1.3;

export function buildAdjacency(g: Graph): Map<number, { to: number; meters: number }[]> {
  const adj = new Map<number, { to: number; meters: number }[]>();
  const push = (a: number, b: number, meters: number) => {
    let list = adj.get(a);
    if (!list) adj.set(a, (list = []));
    list.push({ to: b, meters });
  };
  for (const [a, b, meters] of g.edges) {
    push(a, b, meters);
    push(b, a, meters);
  }
  return adj;
}

/**
 * 找最近的图节点。
 *
 * 朴素做法是线性扫全图。节点 4000 多个、每次请求扫一遍，够快，
 * 而且不引入网格索引的复杂度。
 */
export function nearestNode(g: Graph, lng: number, lat: number): { index: number; meters: number } {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < g.nodes.length; i++) {
    const d = haversine([lng, lat], g.nodes[i]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, meters: bestD };
}

/** 二叉堆，A* 的开放列表用 */
class MinHeap {
  private items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(priority: number, value: number) {
    const a = this.items;
    a.push([priority, value]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.items;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * A* 最短路。找不到路时返回 null——图里有孤岛（主分量占 93.9%），
 * 起终点落在不同分量上就是走不通，如实返回，不假装能到。
 */
export function route(
  g: Graph,
  adj: Map<number, { to: number; meters: number }[]>,
  from: [number, number],
  to: [number, number],
): RouteResult | null {
  const fromSnap = nearestNode(g, from[0], from[1]);
  const toSnap = nearestNode(g, to[0], to[1]);
  const start = fromSnap.index;
  const goal = toSnap.index;
  if (start < 0 || goal < 0) return null;

  const gScore = new Map<number, number>([[start, 0]]);
  const cameFrom = new Map<number, number>();
  const closed = new Set<number>();
  const open = new MinHeap();
  open.push(0, start);

  while (open.size) {
    const [, cur] = open.pop()!;
    if (cur === goal) break;
    if (closed.has(cur)) continue;
    closed.add(cur);

    const curG = gScore.get(cur)!;
    for (const { to: next, meters } of adj.get(cur) ?? []) {
      if (closed.has(next)) continue;
      const tentative = curG + meters;
      if (tentative < (gScore.get(next) ?? Infinity)) {
        gScore.set(next, tentative);
        cameFrom.set(next, cur);
        open.push(tentative + haversine(g.nodes[next], g.nodes[goal]), next);
      }
    }
  }

  if (!gScore.has(goal)) return null;

  const path: number[] = [];
  for (let n = goal; ; n = cameFrom.get(n)!) {
    path.push(n);
    if (n === start) break;
  }
  path.reverse();

  const meters = gScore.get(goal)!;
  return {
    path,
    coords: path.map((i) => g.nodes[i]),
    meters,
    minutes: meters / WALK_SPEED / 60,
    snapFrom: fromSnap.meters,
    snapTo: toSnap.meters,
  };
}
