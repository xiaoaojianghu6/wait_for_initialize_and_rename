/**
 * 把植被画进两张 PNG：楼栋后面的 veg-back、楼栋前面的 veg-front。
 *
 * 之前每棵树是一个 <use>，整张 SVG 有 1.1 万个节点，浏览器解析和合成都吃力；
 * 改成位图以后节点数归零，遮挡关系按"树是否压在楼栋包围盒下方"拆两层近似。
 */

import { Raster, encodePNG } from "./raster.mjs";

const COLORS = {
  plane: { trunk: [125, 90, 60], canopy: [[111, 154, 68], [123, 168, 76], [136, 178, 87], [157, 192, 106]] },
  "plane-gold": { trunk: [125, 90, 60], canopy: [[181, 138, 60], [199, 156, 74], [220, 180, 92], [236, 203, 120]] },
  camphor: { trunk: [109, 77, 52], canopy: [[63, 107, 52], [74, 122, 60], [87, 140, 71], [107, 160, 85]] },
  ginkgo: { trunk: [122, 88, 58], canopy: [[157, 181, 76], [179, 201, 95], [211, 223, 138]] },
  pine: { trunk: [107, 75, 51], canopy: [[47, 91, 58], [53, 107, 65], [63, 122, 73]] },
  fir: { trunk: [101, 70, 47], canopy: [[73, 122, 69], [93, 145, 83], [109, 163, 95]] },
  bush: { trunk: null, canopy: [[85, 127, 60], [99, 146, 66], [117, 162, 78], [138, 181, 92]] },
  flower: { trunk: null, canopy: [[94, 138, 65], [109, 154, 74], [127, 174, 85]] },
  grass: { trunk: null, canopy: [[118, 160, 74], [140, 180, 92]] },
};

const FLOWER_DOTS = [
  [240, 176, 184],
  [246, 207, 126],
  [231, 154, 174],
  [242, 194, 206],
];

function ellipse(r, cx, cy, rx, ry, color, alpha) {
  for (let y = Math.round(cy - ry); y <= Math.round(cy + ry); y += 1) {
    for (let x = Math.round(cx - rx); x <= Math.round(cx + rx); x += 1) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) r.blend(x, y, color, alpha);
    }
  }
}

function disc(r, cx, cy, rad, color, alpha = 1) {
  const rr = rad * rad;
  for (let y = Math.round(cy - rad); y <= Math.round(cy + rad); y += 1) {
    for (let x = Math.round(cx - rad); x <= Math.round(cx + rad); x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= rr) r.blend(x, y, color, alpha);
    }
  }
}

function triangle(r, ax, ay, bx, by, cx2, cy2, color) {
  r.fillPoly([[ax, ay], [bx, by], [cx2, cy2]], color, 1);
}

// 全局缩小 + 半透明：树要有透明感，不能把楼糊死（用户反馈）
const TREE_SCALE = 0.72;
const CANOPY_A = 0.62;
const TRUNK_A = 0.72;

export function drawTree(r, kind, x, y, s) {
  s *= TREE_SCALE;
  const palette = COLORS[kind] ?? COLORS.camphor;
  const shadow = [58, 44, 30];
  ellipse(r, x + 0.6 * s, y + 0.1 * s, 6.4 * s, 1.9 * s, shadow, 0.1);
  const canopy = palette.canopy;

  if (kind === "pine" || kind === "fir") {
    const tall = kind === "fir" ? 21 : 18;
    const base = kind === "fir" ? 3.2 : 4.4;
    if (palette.trunk) {
      r.strokeLine([[x, y], [x, y - 3.2 * s]], Math.max(1, 1.1 * s), palette.trunk, TRUNK_A);
    }
    // 自下而上的三层塔形
    const layers = [
      [y - 2 * s, base * s, canopy[0]],
      [y - (tall * 0.45) * s, base * 0.68 * s, canopy[1]],
      [y - tall * s, base * 0.42 * s, canopy[2]],
    ];
    for (const [ly, half, color] of layers) {
      r.fillPoly([[x, ly - half * 1.5], [x - half, ly + half * 0.6], [x + half, ly + half * 0.6]], color, CANOPY_A);
    }
    return;
  }

  if (palette.trunk) {
    const trunkH = (kind === "ginkgo" ? 7.2 : kind === "plane" ? 7.6 : 6.6) * s;
    r.strokeLine([[x, y], [x, y - trunkH]], Math.max(1, 1.3 * s), palette.trunk, TRUNK_A);
  }

  if (kind === "ginkgo") {
    ellipse(r, x, y - 13.6 * s, 4.4 * s, 6.6 * s, canopy[0], CANOPY_A);
    ellipse(r, x, y - 13.4 * s, 3.1 * s, 5.2 * s, canopy[1], CANOPY_A);
    ellipse(r, x - 0.4 * s, y - 12.4 * s, 1.2 * s, 3 * s, canopy[2], CANOPY_A);
    return;
  }

  if (kind === "plane" || kind === "plane-gold") {
    const blobs = [
      [-3.2, -10.4, 4.5, 0],
      [3.1, -10.8, 4.3, 1],
      [-0.2, -13.4, 4.9, 2],
      [-3.4, -14.2, 3.1, 3],
      [2.4, -15.2, 3.2, 3],
      [0.4, -16.8, 2.5, 3],
    ];
    for (const [bx, by, br, ci] of blobs) disc(r, x + bx * s, y + by * s, br * s, canopy[ci], CANOPY_A);
    return;
  }

  if (kind === "camphor") {
    const blobs = [
      [-2.8, -9.2, 3.9, 0],
      [2.7, -9.5, 3.7, 1],
      [0, -12.2, 4.4, 2],
      [-2.6, -13.6, 2.9, 2],
      [2.1, -14.2, 2.6, 3],
      [0.2, -15.4, 2, 3],
    ];
    for (const [bx, by, br, ci] of blobs) disc(r, x + bx * s, y + by * s, br * s, canopy[ci], CANOPY_A);
    return;
  }

  if (kind === "bush") {
    const blobs = [
      [-2.6, -2.6, 2.9, 0],
      [0, -3.6, 3.6, 1],
      [2.8, -2.8, 2.8, 2],
      [-0.6, -5.4, 2, 3],
    ];
    for (const [bx, by, br, ci] of blobs) disc(r, x + bx * s, y + by * s, br * s, canopy[ci], CANOPY_A);
    return;
  }

  if (kind === "flower") {
    const blobs = [
      [-2, -1.5, 1.5, 0],
      [1.2, -1.9, 1.7, 1],
      [-0.4, -2.6, 1.3, 2],
    ];
    for (const [bx, by, br, ci] of blobs) disc(r, x + bx * s, y + by * s, br * s, canopy[ci], CANOPY_A);
    const dots = [
      [-2.4, -2.8],
      [-1.1, -3.6],
      [0.7, -3.3],
      [2.1, -2.6],
    ];
    dots.forEach(([bx, by], i) => {
      const color = FLOWER_DOTS[i % FLOWER_DOTS.length];
      disc(r, x + bx * s, y + by * s, Math.max(0.6, 0.75 * s), color, 0.7);
    });
    return;
  }

  // grass
  for (const [bx, by] of [[-2.2, -3.6], [-1, -4.2], [0.3, -3.4], [1.5, -4], [2.4, -2.8]]) {
    r.strokeLine([[x, y], [x + bx * s, y + by * s]], Math.max(1, 0.8 * s), canopy[0], 0.55);
  }
  for (const [bx, by] of [[-1.8, -2.4], [1.1, -2.6]]) {
    r.strokeLine([[x, y], [x + bx * s, y + by * s]], Math.max(1, 0.7 * s), canopy[1], 0.55);
  }
}

/**
 * @param {Array<{kind:string,x:number,y:number,s:number}>} items 输出像素坐标（已经是 /SS 的）
 * @param {Array<{x0:number,y0:number,x1:number,y1:number}>} boxes 楼栋包围盒（输出像素）
 */
export function renderVegetation(items, boxes, width, height) {
  const back = new Raster(width, height);
  const front = new Raster(width, height);
  const sorted = [...items].sort((a, b) => a.y - b.y);

  const inFrontOfBuilding = (x, y) => {
    for (const box of boxes) {
      // 只有紧贴楼栋南侧、树冠确实压到墙脚的少数树才算「楼前」（太宽会让楼像埋在树里）
      if (x < box.x0 - 2 || x > box.x1 + 2) continue;
      if (y < box.y1 - 1 || y > box.y1 + 5) continue;
      return true;
    }
    return false;
  };

  for (const item of sorted) {
    const x = Math.round(item.x);
    const y = Math.round(item.y);
    const target = inFrontOfBuilding(x, y) ? front : back;
    drawTree(target, item.kind, x, y, item.s);
  }

  return {
    back: encodePNG(width, height, back.data),
    front: encodePNG(width, height, front.data),
  };
}
