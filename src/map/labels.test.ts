/**
 * 楼名分层：名字太多会把地图糊住，所以按类别决定什么时候出现。
 * 这里锁住三件事：默认层级、单栋覆盖、无名楼栋一律压到最后。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  labelTierFor,
  parseLabelsConfig,
  tierForBuilding,
  DEFAULT_LABELS,
  pickGroupOwner,
  priorityFor,
  ringAreaM2,
} from "./labels";

test("默认层级：教学一进来就有，体育放大一些，其他最后", () => {
  assert.equal(labelTierFor("teaching", true), 0);
  assert.equal(labelTierFor("canteen", true), 0);
  assert.equal(labelTierFor("dorm", true), 0);
  assert.equal(labelTierFor("sports", true), 1);
  assert.equal(labelTierFor("staff", true), 1);
  assert.equal(labelTierFor("other", true), 2);
});

test("没名字的楼一律最后，不管什么类别", () => {
  assert.equal(labelTierFor("teaching", false), 2);
  assert.equal(labelTierFor("sports", false), 2);
});

test("单栋覆盖优先于类别", () => {
  const cfg = parseLabelsConfig({ overrides: { 光谷体育馆: 14 } });
  assert.equal(tierForBuilding("光谷体育馆", "sports", cfg), 0);
  assert.equal(tierForBuilding("球类馆", "sports", cfg), 1);
});

test("yaml 里漏掉的类别沿用默认，不会漏成不显示", () => {
  const cfg = parseLabelsConfig({ tiers: [{ zoom: 14, categories: ["canteen"] }] });
  assert.deepEqual(cfg.tiers[0], ["canteen", ...DEFAULT_LABELS.tiers[0].filter((c) => c !== "canteen")]);
  assert.ok(cfg.tiers[1].includes("sports"));
});

test("坏输入不炸：null、字符串、非法 zoom 都能收住", () => {
  for (const raw of [null, undefined, "", 42, { tiers: "nope" }]) {
    const cfg = parseLabelsConfig(raw);
    assert.equal(cfg.tiers[0].length > 0, true);
  }
  const cfg = parseLabelsConfig({ tiers: [{ zoom: 999, categories: ["other"] }] });
  assert.ok(cfg.tiers[2].includes("other"));
});

test("同名一片里选离重心最近的一栋显示名字", () => {
  // 四栋排成一条，重心在 3 附近；第三栋（索引 2）离重心最近
  const pts: [number, number][] = [[0, 0], [1, 0.1], [5, 0], [6, 0]];
  assert.equal(pickGroupOwner(pts), 2);
  assert.equal(pickGroupOwner([[114.41, 30.51]]), 0);
  assert.equal(pickGroupOwner([]), -1);
});

// ---- 同档里谁先占位（symbol-sort-key 用的 priority） ----

test("面积：100 米见方约一万平方米（只用来比大小，容差放到 5%）", () => {
  // 纬度 30.51 处，0.0009 度经度约 86 米，0.0009 度纬度约 99 米
  const ring: [number, number][] = [
    [114.4, 30.51],
    [114.4009, 30.51],
    [114.4009, 30.5109],
    [114.4, 30.5109],
  ];
  const m2 = ringAreaM2(ring);
  assert.ok(m2 > 8000 && m2 < 9000, `实际 ${m2}`);
  assert.equal(ringAreaM2([]), 0);
});

test("占位顺序：有名字的教学楼优先于无名的教职工住宅", () => {
  const teaching = priorityFor({ name: "东九教学楼", category: "teaching", areaM2: 4000 });
  const staff = priorityFor({ name: null, category: "staff", areaM2: 4000 });
  assert.ok(teaching < staff, `${teaching} 应小于 ${staff}`);
});

test("占位顺序：同类同面积时，被标注过的（有 tags）更靠前", () => {
  const plain = priorityFor({ name: "西一舍", category: "dorm", areaM2: 1200 });
  const tagged = priorityFor({ name: "西一舍", category: "dorm", areaM2: 1200, hasTags: true });
  assert.ok(tagged < plain);
});

test("占位顺序：同类同标签时，体量大的更靠前，但不会因为大就把小楼压到看不见", () => {
  const big = priorityFor({ name: "光谷体育馆", category: "sports", areaM2: 30000 });
  const small = priorityFor({ name: "网球场", category: "sports", areaM2: 400 });
  assert.ok(big < small);
  assert.ok(small - big < 2000, "体量最多拉开 30 分（×100 后 3000），不该是无限差距");
});

test("占位顺序：越小越先摆，所以没名字的一律排在有名之后", () => {
  const named = priorityFor({ name: "南一楼", category: "other", areaM2: 900 });
  const unnamed = priorityFor({ name: "", category: "other", areaM2: 900 });
  assert.ok(unnamed > named);
});
