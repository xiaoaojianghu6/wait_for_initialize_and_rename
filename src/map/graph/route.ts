/**
 * 路网寻路：最近节点吸附 + A*。
 *
 * 图数据来自 campus/graph.json，由 scripts/build-campus.ts 从 OSM 生成。
 */

export type Graph = {
  bbox: [number, number, number, number];
  nodes: [number, number][];
  /** [a, b, 米, mode, campus]。mode=0 只能步行，1 骑行可走；campus=1 两端都在校园内 */
  edges: [number, number, number, number, number][];
};

export type TravelMode = "walk" | "ride";

export type RouteResult = {
  /** 途经节点下标序列 */
  path: number[];
  /** 路线坐标 [lng, lat][]，可直接画到地图上 */
  coords: [number, number][];
  meters: number;
  /** 按所选通行方式估算的分钟数 */
  minutes: number;
  /** 起点被吸附到路网时偏了多少米 */
  snapFrom: number;
  /** 终点被吸附到路网时偏了多少米 */
  snapTo: number;
  mode: TravelMode;
  /** 路线里有几段是只能步行的（骑行模式下要下车推） */
  walkOnlyMeters: number;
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

/** 速度，米每秒。校园里正常走约 1.3，电动车约 4。 */
export const SPEED: Record<TravelMode, number> = { walk: 1.3, ride: 4 };

export function buildAdjacency(g: Graph): Map<number, { to: number; meters: number; mode: number }[]> {
  const adj = new Map<number, { to: number; meters: number; mode: number }[]>();
  const push = (a: number, b: number, meters: number, mode: number) => {
    let list = adj.get(a);
    if (!list) adj.set(a, (list = []));
    list.push({ to: b, meters, mode });
  };
  for (const [a, b, meters, mode] of g.edges) {
    push(a, b, meters, mode);
    push(b, a, meters, mode);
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
 * A* 最短路。找不到路时返回 null——图里有孤岛（主分量占 97.9%），
 * 起终点落在不同分量上就是走不通，如实返回，不假装能到。
 *
 * 骑行模式按标准导航的做法：**起点终点那段走路，中间骑车**。
 * 车不能骑进教学楼，也不能停在别人宿舍楼门口，所以起终点各有一段是步行的。
 * 中间路段只走骑行可走的路（实线），不走步行道（虚线）——那不是「下车推」，
 * 是压根不该骑进去。
 *
 * 步行模式所有路都能走。
 */
export function route(
  g: Graph,
  adj: Map<number, { to: number; meters: number; mode: number }[]>,
  from: [number, number],
  to: [number, number],
  mode: TravelMode = "walk",
): RouteResult | null {
  const fromSnap = nearestNode(g, from[0], from[1]);
  const toSnap = nearestNode(g, to[0], to[1]);
  const start = fromSnap.index;
  const goal = toSnap.index;
  if (start < 0 || goal < 0) return null;

  const walkSpeed = SPEED.walk;
  const rideSpeed = SPEED.ride;
  /** 骑行模式下，起终点各这么远的一段按步行算 */
  const ACCESS_METERS = 120;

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
    for (const edge of adj.get(cur) ?? []) {
      if (closed.has(edge.to)) continue;

      // 骑行模式下：只能步行的路段一律不走（除了起终点附近那段）
      if (mode === "ride" && edge.mode === 0) {
        const nearEndpoints =
          haversine(g.nodes[cur], g.nodes[start]) < ACCESS_METERS ||
          haversine(g.nodes[cur], g.nodes[goal]) < ACCESS_METERS;
        if (!nearEndpoints) continue;
      }

      const rideable = mode === "ride" && edge.mode === 1;
      const seconds = edge.meters / (rideable ? rideSpeed : walkSpeed);
      const tentative = curG + seconds;
      if (tentative < (gScore.get(edge.to) ?? Infinity)) {
        gScore.set(edge.to, tentative);
        cameFrom.set(edge.to, cur);
        open.push(tentative + haversine(g.nodes[edge.to], g.nodes[goal]) / rideSpeed, edge.to);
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

  let meters = 0;
  let walkOnlyMeters = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const e = (adj.get(path[i]) ?? []).find((x) => x.to === path[i + 1]);
    if (!e) continue;
    meters += e.meters;
    if (e.mode === 0) walkOnlyMeters += e.meters;
  }

  return {
    path,
    coords: path.map((i) => g.nodes[i]),
    meters,
    minutes: gScore.get(goal)! / 60,
    snapFrom: fromSnap.meters,
    snapTo: toSnap.meters,
    mode,
    walkOnlyMeters,
  };
}
