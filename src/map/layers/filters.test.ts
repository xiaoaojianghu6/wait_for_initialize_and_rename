import test from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, type Category } from "@/map/category";
import {
  CAMPUS_OUTLINE_ID,
  buildingFillFilter,
  buildingLabelFilter,
  buildingOutlineFilter,
  groundFilter,
  withUnnamedOnly,
} from "@/map/layers/filters";

const cats: (Category | null)[] = [null, ...CATEGORIES];

/** 过滤表达式里有没有「排除校园轮廓」这一条 */
function excludesOutline(filter: unknown): boolean {
  return JSON.stringify(filter).includes(CAMPUS_OUTLINE_ID);
}

test("楼体填色：任何分类分支都排除整座校园的轮廓", () => {
  for (const c of cats) {
    const f = buildingFillFilter(c);
    assert.ok(excludesOutline(f), `分类 ${c} 的填色过滤漏了轮廓排除`);
  }
});

test("楼体描边：任何分类分支都排除整座校园的轮廓", () => {
  for (const c of cats) assert.ok(excludesOutline(buildingOutlineFilter(c)), `描边漏了：${c}`);
});

test("楼名：排除轮廓，同时按层级与分类过滤", () => {
  for (const c of cats) {
    for (const tier of [0, 1, 2]) {
      const f = buildingLabelFilter(tier, c);
      assert.ok(excludesOutline(f), `楼名漏了轮廓排除：${c}/${tier}`);
      assert.ok(JSON.stringify(f).includes("labelTier"), `楼名漏了层级条件：${c}/${tier}`);
    }
  }
});

test("楼体填色不画铺装地面", () => {
  for (const c of cats) assert.ok(JSON.stringify(buildingFillFilter(c)).includes("ground"));
});

test("铺装地面只在全部或体育时显示", () => {
  assert.ok(JSON.stringify(groundFilter(null)).includes('"ground"'));
  assert.ok(JSON.stringify(groundFilter("sports")).includes('"ground"'));
  assert.ok(JSON.stringify(groundFilter("college")).includes("__none__"));
});

test("只看无名楼：把名字为空的条件叠上去，且不丢掉排除校园轮廓", () => {
  const off = JSON.stringify(withUnnamedOnly(buildingFillFilter(null), false));
  assert.ok(!off.includes("coalesce"), "关掉时不加条件");

  for (const c of [null, ...cats] as const) {
    const on = withUnnamedOnly(buildingFillFilter(c), true);
    const text = JSON.stringify(on);
    assert.ok(text.includes("coalesce"), "打开时要按名字为空筛");
    assert.ok(text.includes("relation/10717498"), "不能让校园轮廓漏出来");
    assert.ok(Array.isArray(on) && on[0] === "all");
  }
});
