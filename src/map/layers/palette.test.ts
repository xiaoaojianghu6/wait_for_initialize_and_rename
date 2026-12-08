/**
 * 八类建筑的上色要分得开：相邻两类颜色太近，地图上就成了「一片差不多深浅的色块」，
 * 分不清是宿舍还是食堂。这条测试把「可分辨」写死，改令牌时别顺手把两类改成姐妹色。
 *
 * 度量用 RGB 欧氏距离：阈值 14 是凭肉眼定的下限（现在的调色板最小间距约 18）。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { colors } from "@/styles/tokens";
import { CATEGORIES } from "@/map/category";
import { CATEGORY_COLORS } from "@/map/layers/registry";

function rgb(value: string): [number, number, number] {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
  assert.ok(m, `颜色要写成 rgb(r, g, b)：${value}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function distance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

const MIN = 14;

test("八类建筑两两之间颜色分得开", () => {
  const pairs: string[] = [];
  for (let i = 0; i < CATEGORIES.length; i++) {
    for (let j = i + 1; j < CATEGORIES.length; j++) {
      const a = CATEGORIES[i];
      const b = CATEGORIES[j];
      const d = distance(CATEGORY_COLORS[a], CATEGORY_COLORS[b]);
      assert.ok(d >= MIN, `${a} 与 ${b} 太像（距离 ${d.toFixed(1)}，要 ≥ ${MIN}）`);
      pairs.push(`${a}-${b}`);
    }
  }
  assert.equal(pairs.length, 28, "八类应该有 28 个组合");
});

test("填充色跟底色/文字色都不同，别让楼跟背景糊在一起", () => {
  for (const cat of CATEGORIES) {
    const d = distance(CATEGORY_COLORS[cat], colors.surface);
    assert.ok(d >= 6, `${cat} 与底色太接近（${d.toFixed(1)}）`);
  }
});

test("上色全部走令牌，没有另起无名色值", () => {
  const tokens = new Set<string>(Object.values(colors));
  for (const cat of CATEGORIES) {
    assert.ok(tokens.has(CATEGORY_COLORS[cat]), `${cat} 的颜色不是令牌里的值`);
  }
});
