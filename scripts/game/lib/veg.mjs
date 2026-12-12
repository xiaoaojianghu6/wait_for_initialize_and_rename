/**
 * 植被层：树 / 灌木 / 花草，全部是矢量实体，跟楼栋一起按 y 排序，
 * 所以树会真的挡住它前面的楼，楼也会挡住它后面的树。
 */

const hash = (x, y, s) => {
  let h = x * 374761393 + y * 668265263 + s * 1442695040888963407;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const round = (n) => Math.round(n * 10) / 10;

/* ── 树种：本地坐标，树根在 (0,0)，树冠向上长 ── */
const SYMBOLS = {
  // 梧桐：华科的招牌，树冠横向铺开，秋天会泛黄
  plane: `<ellipse class="vg-sh" cx="0.6" cy="0.1" rx="7.4" ry="2.1"/>
<path d="M-1 0L-0.5 -7.6L0.6 -7.6L1 0Z" fill="#7d5a3c" stroke="#4a3424" stroke-width="0.4"/>
<path d="M0 -6.4L-3.4 -9.4M0 -6.9L3.2 -9.6" stroke="#4a3424" stroke-width="0.7" fill="none"/>
<circle cx="-3.2" cy="-10.4" r="4.5" fill="#6f9a44"/>
<circle cx="3.1" cy="-10.8" r="4.3" fill="#7ba84c"/>
<circle cx="-0.2" cy="-13.4" r="4.9" fill="#88b257"/>
<circle cx="-3.4" cy="-14.2" r="3.1" fill="#9dc06a"/>
<circle cx="2.4" cy="-15.2" r="3.2" fill="#a8c874"/>
<circle cx="0.4" cy="-16.8" r="2.5" fill="#b7d287"/>`,
  "plane-gold": `<ellipse class="vg-sh" cx="0.6" cy="0.1" rx="7.4" ry="2.1"/>
<path d="M-1 0L-0.5 -7.6L0.6 -7.6L1 0Z" fill="#7d5a3c" stroke="#4a3424" stroke-width="0.4"/>
<path d="M0 -6.4L-3.4 -9.4M0 -6.9L3.2 -9.6" stroke="#4a3424" stroke-width="0.7" fill="none"/>
<circle cx="-3.2" cy="-10.4" r="4.5" fill="#b58a3c"/>
<circle cx="3.1" cy="-10.8" r="4.3" fill="#c79c4a"/>
<circle cx="-0.2" cy="-13.4" r="4.9" fill="#dcb45c"/>
<circle cx="-3.4" cy="-14.2" r="3.1" fill="#eccb78"/>
<circle cx="2.4" cy="-15.2" r="3.2" fill="#f0d489"/>
<circle cx="0.4" cy="-16.8" r="2.5" fill="#f6e0a4"/>`,
  // 香樟：常绿，树冠更圆、更暗
  camphor: `<ellipse class="vg-sh" cx="0.6" cy="0.1" rx="6.2" ry="1.9"/>
<path d="M-0.9 0L-0.5 -6.4L0.5 -6.4L0.9 0Z" fill="#6d4d34" stroke="#42301f" stroke-width="0.4"/>
<circle cx="-2.8" cy="-9.2" r="3.9" fill="#3f6b34"/>
<circle cx="2.7" cy="-9.5" r="3.7" fill="#4a7a3c"/>
<circle cx="0" cy="-12.2" r="4.4" fill="#578c47"/>
<circle cx="-2.6" cy="-13.6" r="2.9" fill="#6ba055"/>
<circle cx="2.1" cy="-14.2" r="2.6" fill="#77ac5e"/>
<circle cx="0.2" cy="-15.4" r="2" fill="#88bb6c"/>`,
  // 银杏：窄而高，秋天一整树金黄
  ginkgo: `<ellipse class="vg-sh" cx="0.5" cy="0.1" rx="4.8" ry="1.6"/>
<path d="M-0.7 0L-0.4 -7.2L0.4 -7.2L0.7 0Z" fill="#7a583a" stroke="#4a3424" stroke-width="0.4"/>
<path d="M0 -6.6L-2.6 -10.4M0 -6.6L2.4 -10.6" stroke="#4a3424" stroke-width="0.6" fill="none"/>
<path d="M0 -20.4C-4.6 -18.6 -5.6 -12.6 -3.2 -9.4C-1.6 -7.6 1.6 -7.6 3.2 -9.4C5.6 -12.6 4.6 -18.6 0 -20.4Z" fill="#9db54c"/>
<path d="M0 -19C-2.8 -17 -3.6 -13 -2 -10.6C-1 -9.4 1 -9.4 2 -10.6C3.6 -13 2.8 -17 0 -19Z" fill="#b3c95f"/>
<path d="M0 -17.4C-1.4 -15.8 -1.8 -13 -0.8 -11.2" stroke="#d3df8a" stroke-width="0.8" fill="none"/>`,
  // 雪松：三层塔形
  pine: `<ellipse class="vg-sh" cx="0.6" cy="0.1" rx="4.6" ry="1.6"/>
<path d="M-0.7 0L-0.4 -3.4L0.4 -3.4L0.7 0Z" fill="#6b4b33" stroke="#42301f" stroke-width="0.4"/>
<path d="M0 -6.6L-4.6 -6.6L0 -1.6L4.6 -6.6Z" fill="#2f5b3a"/>
<path d="M0 -12.2L-3.8 -11L0 -4.6L3.8 -11Z" fill="#356b41"/>
<path d="M0 -18.4L-2.9 -16.4L0 -9.4L2.9 -16.4Z" fill="#3f7a49"/>
<path d="M0 -18.8L-1.1 -16.6L0 -15.2L1.1 -16.6Z" fill="#548c58"/>`,
  // 水杉：细高锥形
  fir: `<ellipse class="vg-sh" cx="0.5" cy="0.1" rx="3.6" ry="1.3"/>
<path d="M-0.6 0L-0.35 -3L0.35 -3L0.6 0Z" fill="#65462f" stroke="#3f2c1c" stroke-width="0.35"/>
<path d="M0 -22.4L-3.4 -2.4L3.4 -2.4Z" fill="#497a45"/>
<path d="M0 -22.4L-1.4 -2.4L0 -2.4Z" fill="#5d9153"/>
<path d="M0 -18.6L-2.2 -7.4L0 -7.4Z" fill="#6da35f"/>`,
  // 灌木丛
  bush: `<ellipse class="vg-sh" cx="0.4" cy="0.1" rx="4.6" ry="1.4"/>
<circle cx="-2.6" cy="-2.6" r="2.9" fill="#557f3c"/>
<circle cx="0" cy="-3.6" r="3.6" fill="#639242"/>
<circle cx="2.8" cy="-2.8" r="2.8" fill="#75a24e"/>
<circle cx="-0.6" cy="-5.4" r="2" fill="#8ab55c"/>`,
  // 花丛：小色块，春天校园里成片
  flower: `<ellipse class="vg-sh" cx="0.3" cy="0.1" rx="3.4" ry="1.1"/>
<circle cx="-2" cy="-1.5" r="1.5" fill="#5e8a41"/>
<circle cx="1.2" cy="-1.9" r="1.7" fill="#6d9a4a"/>
<circle cx="-0.4" cy="-2.6" r="1.3" fill="#7fae55"/>
<circle cx="-2.4" cy="-2.8" r="0.75" fill="#f0b0b8"/>
<circle cx="-1.1" cy="-3.6" r="0.65" fill="#f6cf7e"/>
<circle cx="0.7" cy="-3.3" r="0.7" fill="#e79aae"/>
<circle cx="2.1" cy="-2.6" r="0.6" fill="#f2c2ce"/>`,
  // 草丛
  grass: `<ellipse class="vg-sh" cx="0.3" cy="0.1" rx="3" ry="0.9"/>
<path d="M-2.2 0L-2.6 -3.6M-1 0L-1 -4.2M0.3 0L0.6 -3.4M1.5 0L2 -4M2.4 0L3 -2.8" stroke="#76a04a" stroke-width="0.8" stroke-linecap="round" fill="none"/>
<path d="M-1.8 0L-2.2 -2.4M1.1 0L1.4 -2.6" stroke="#8cb45c" stroke-width="0.7" stroke-linecap="round" fill="none"/>`,
};

const TREE_KINDS = ["plane", "camphor", "ginkgo", "pine", "fir"];

const pickTree = (h, roadside) => {
  if (roadside) return h > 0.35 ? "plane" : h > 0.18 ? "camphor" : h > 0.1 ? "ginkgo" : "pine";
  if (h > 0.62) return "camphor";
  if (h > 0.42) return "plane";
  if (h > 0.26) return "pine";
  if (h > 0.14) return "fir";
  return "ginkgo";
};

/**
 * @param {object} o
 * @param {{at:(x:number,y:number)=>boolean}} o.waterMask 内部像素
 * @param {object} o.roadMask 内部像素
 * @param {object} o.pitchMask 内部像素（操场/球场/跑道，不长树）
 * @param {object} o.forestMask
 * @param {object} o.parkMask
 * @param {boolean} o.inBound (x,y)=>boolean，内部像素
 * @param {Array} o.roads 道路（pts 为内部像素）
 * @param {number} o.SS
 */
export function buildVegetation({ waterMask, roadMask, pitchMask, forestMask, parkMask, buildingMask, roads, inBound, SS, boxes = [] }) {
  const items = [];
  const props = [];
  let trees = 0;
  let shrubs = 0;
  let flowers = 0;
  let grass = 0;
  let propTick = 0;

  const blocked = (x, y, pad = 3.2) => {
    const p = pad * SS;
    for (const [ox, oy] of [[0, 0], [p, 0], [-p, 0], [0, p], [0, -p], [p, p], [-p, -p], [p, -p], [-p, p]]) {
      if (buildingMask.at(x + ox, y + oy)) return true;
    }
    // 楼栋包围盒额外留白：树根不能贴着墙根长，否则树冠会糊在立面上
    const m = 2.2 * SS;
    for (const b of boxes) {
      if (x > b.x0 - m && x < b.x1 + m && y > b.y0 - m && y < b.y1 + m * 1.6) return true;
    }
    return waterMask.at(x, y) || roadMask.at(x, y) || pitchMask.at(x, y) || !inBound(x, y);
  };

  const put = (kind, x, y, s, z, cls = "") => {
    const vx = round(x / SS);
    const vy = round(y / SS);
    const c = cls ? ` class="${cls}"` : "";
    items.push({
      y: vy + z * 0.001,
      kind,
      px: vx,
      py: vy,
      sc: round(s),
      v: `<use${c} href="#vg-${kind}" transform="translate(${vx} ${vy}) scale(${round(s)})"/>`,
    });
  };

  const plantTree = (x, y, s, roadside = false) => {
    const h = hash(Math.round(x), Math.round(y), 71);
    let kind = pickTree(h, roadside);
    if (kind === "plane" && hash(Math.round(x), Math.round(y), 103) < 0.22) kind = "plane-gold";
    put(kind, x, y, s, 0);
    trees++;
    // 每 47 棵树留一个高倍精灵落点（近看时叠真树插画）；plane-gold 用 plane、fir 用 pine 的素材
    propTick++;
    if (propTick % 47 === 0) {
      const spriteKind = kind === "plane-gold" ? "plane" : kind === "fir" ? "pine" : kind;
      const vx2 = Math.round(x / SS);
      const vy2 = Math.round(y / SS);
      props.push({ kind: spriteKind, x: vx2, y: vy2, s: Math.round(s * 100) / 100 });
    }
  };

  /* 1) 林地：稍密，樟/松/杉为主（用户反馈树太密挡楼，全线降密度） */
  const FSTEP = 11 * SS;
  for (let gy = 0; gy < forestMask.h; gy += FSTEP) {
    for (let gx = 0; gx < forestMask.w; gx += FSTEP) {
      const hx = hash(gx, gy, 41);
      const hy = hash(gx, gy, 43);
      const x = gx + hx * FSTEP;
      const y = gy + hy * FSTEP;
      if (!forestMask.at(x, y) || blocked(x, y)) continue;
      if (hash(gx, gy, 47) > 0.18) continue;
      plantTree(x, y, 0.92 + hx * 0.55);
    }
  }

  /* 2) 公园：疏朗，梧桐/银杏多一点 */
  const PSTEP = 13 * SS;
  for (let gy = 0; gy < parkMask.h; gy += PSTEP) {
    for (let gx = 0; gx < parkMask.w; gx += PSTEP) {
      const hx = hash(gx, gy, 61);
      const hy = hash(gx, gy, 67);
      const x = gx + hx * PSTEP;
      const y = gy + hy * PSTEP;
      if (!parkMask.at(x, y) || forestMask.at(x, y) || blocked(x, y)) continue;
      if (hash(gx, gy, 71) > 0.15) continue;
      plantTree(x, y, 0.9 + hx * 0.5);
    }
  }

  /* 3) 草地零星树 + 灌木 + 花草 + 草丛 */
  const GSTEP = 12 * SS;
  for (let gy = 0; gy < forestMask.h; gy += GSTEP) {
    for (let gx = 0; gx < forestMask.w; gx += GSTEP) {
      const hx = hash(gx, gy, 81);
      const hy = hash(gx, gy, 83);
      const x = gx + hx * GSTEP;
      const y = gy + hy * GSTEP;
      if (blocked(x, y)) continue;
      const h = hash(gx, gy, 87);
      if (h > 0.7) {
        put("bush", x, y, 0.8 + hx * 0.5, 1);
        shrubs++;
      } else if (h > 0.56 && (parkMask.at(x, y) || hash(gx, gy, 91) > 0.45)) {
        put("flower", x, y, 0.85 + hx * 0.5, 2, "vg-mini");
        flowers++;
      } else if (h > 0.28) {
        put("grass", x, y, 0.8 + hx * 0.55, 3, "vg-mini");
        grass++;
      }
    }
  }

  /* 4) 行道树：梧桐为主，沿路两侧成排 */
  for (const r of roads) {
    const hw = r.tags.highway;
    if (r.foot || hw === "trunk" || hw === "primary" || hw === "trunk_link") continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, ay] = r.pts[i];
      const [bx, by] = r.pts[i + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ux = dx / len;
      const uy = dy / len;
      const step = 11 * SS;
      for (let t = step * 0.45; t < len; t += step) {
        for (const side of [-1, 1]) {
          const h = hash(Math.round(ax + t), Math.round(ay + t) + side, 97);
          if (h > 0.5) continue;
          const off = r.w / 2 + (2.4 + h * 2.6) * SS;
          const x = ax + ux * t - uy * off * side;
          const y = ay + uy * t + ux * off * side;
          if (blocked(x, y, 2.4)) continue;
          plantTree(x, y, 0.88 + h * 0.42, true);
        }
      }
    }
  }

  /* 5) 建筑旁的树：按用户要求，剩下的树以半透明形式贴着建筑长 */
  for (const box of boxes) {
    const x0 = box.x0 / SS;
    const x1 = box.x1 / SS;
    const y0 = box.y0 / SS;
    const y1 = box.y1 / SS;
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < 8 || h < 6) continue;
    const big = w * h > 900;
    const n = big ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const fx = hash(Math.round(x0) + i, Math.round(y1), 101);
      const x = x0 + 2 + fx * Math.max(1, w - 4);
      const y = y1 + 1.5 + hash(Math.round(x0) + i, Math.round(y1) + 7, 103) * 3.2;
      if (hash(Math.round(x0) + i, Math.round(y1) + 3, 107) > 0.8) continue;
      if (blocked(x, y, 1.2)) continue;
      plantTree(x, y, 0.8 + fx * 0.35);
    }
  }

  return { items, props, counts: { trees, shrubs, flowers, grass }, symbols: SYMBOLS };
}
