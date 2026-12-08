/**
 * 楼名分层：名字太多会把地图糊住，所以按类别决定什么时候出现。
 * 这里锁住三件事：默认层级、单栋覆盖、无名楼栋一律压到最后。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { labelTierFor, parseLabelsConfig, tierForBuilding, DEFAULT_LABELS, pickGroupOwner } from "./labels";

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
