/**
 * 配色分层：建筑是背景板，生活点是「要找的东西」，活动是「现在有事」。
 *
 * 之前的毛病是建筑填色淡到只剩 1.06–1.31 的对比度、彼此糊成一片，
 * 而一个充电桩用主蓝反而最扎眼——层级倒置。所以这里锁住四件事：
 * 1) 八类建筑填色两两分得开，且都靠成对的描边色定型（白楼没有线就消失）
 * 2) 生活点自成一套中饱和色，与背景拉开，但门与入口可以同色（都是通道）
 * 3) 强色（主色、危险红、活动红）永远不拿来铺建筑面
 * 4) 所有颜色都来自令牌，没有另起无名色值
 *
 * 度量用 RGB 欧氏距离：阈值按当前调色板留了余量（实测最小 20.2 / 140.7 / 44.2）。
 */
import test from "node:test";
import assert from "node:assert/strict";
import { colors } from "@/styles/tokens";
import { CATEGORIES, POI_CATEGORIES } from "@/map/category";
import { CATEGORY_COLORS, CATEGORY_LINES, POI_COLORS } from "@/map/layers/registry";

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

const FILL_MIN = 18;
const STROKE_MIN = 100;
const POI_MIN = 40;

test("八类建筑填色两两分得开", () => {
  let pairs = 0;
  for (let i = 0; i < CATEGORIES.length; i++) {
    for (let j = i + 1; j < CATEGORIES.length; j++) {
      const a = CATEGORIES[i];
      const b = CATEGORIES[j];
      const d = distance(CATEGORY_COLORS[a], CATEGORY_COLORS[b]);
      assert.ok(d >= FILL_MIN, `${a} 与 ${b} 太像（距离 ${d.toFixed(1)}，要 ≥ ${FILL_MIN}）`);
      pairs++;
    }
  }
  assert.equal(pairs, 28, "八类应该有 28 个组合");
});

test("每类都有成对描边色，且和自身填色拉开距离（白楼靠线定型）", () => {
  for (const cat of CATEGORIES) {
    const line = CATEGORY_LINES[cat];
    assert.ok(line, `${cat} 没有描边色`);
    const d = distance(CATEGORY_COLORS[cat], line);
    assert.ok(d >= STROKE_MIN, `${cat} 的描边与填色太近（${d.toFixed(1)}）`);
    const dbg = distance(line, colors.surface);
    assert.ok(dbg >= STROKE_MIN, `${cat} 的描边与底色太近（${dbg.toFixed(1)}）`);
  }
});

test("白色建筑（其他）也必须有线，否则会糊在底图上", () => {
  assert.equal(CATEGORY_COLORS.other, colors.cat_other);
  assert.notEqual(CATEGORY_LINES.other, colors.cat_other);
  assert.ok(distance(CATEGORY_LINES.other, colors.surface) >= STROKE_MIN);
});

test("强色不铺面：建筑填色里不许出现主色、危险红、活动红", () => {
  const reserved = new Set<string>([
    colors.primary,
    colors.danger,
    colors.act_live,
    colors.hot_flame,
  ]);
  for (const cat of CATEGORIES) {
    assert.ok(!reserved.has(CATEGORY_COLORS[cat]), `${cat} 用了强色 ${CATEGORY_COLORS[cat]}`);
  }
});

test("生活点自成一套色：彼此分得开（门与入口都是通道，可同色）", () => {
  const pairs = POI_CATEGORIES.filter((c) => c !== "gate" && c !== "entrance");
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const a = pairs[i];
      const b = pairs[j];
      const d = distance(POI_COLORS[a], POI_COLORS[b]);
      assert.ok(d >= POI_MIN, `生活点 ${a} 与 ${b} 太像（${d.toFixed(1)}）`);
    }
  }
  assert.equal(distance(POI_COLORS.gate, POI_COLORS.entrance), 0, "门与入口共用通道色");
});

test("生活点与建筑填色不能撞色：点必须比楼显眼", () => {
  for (const p of POI_CATEGORIES) {
    for (const c of CATEGORIES) {
      const d = distance(POI_COLORS[p], CATEGORY_COLORS[c]);
      assert.ok(d >= POI_MIN, `生活点 ${p} 与建筑 ${c} 撞色（${d.toFixed(1)}）`);
    }
  }
});

test("上色全部走令牌，没有另起无名色值", () => {
  const tokens = new Set<string>(Object.values(colors));
  for (const cat of CATEGORIES) {
    assert.ok(tokens.has(CATEGORY_COLORS[cat]), `${cat} 填色不是令牌里的值`);
    assert.ok(tokens.has(CATEGORY_LINES[cat]), `${cat} 描边不是令牌里的值`);
  }
  for (const p of POI_CATEGORIES) {
    assert.ok(tokens.has(POI_COLORS[p]), `生活点 ${p} 不是令牌里的值`);
  }
});
