import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MY_CAR_KEY,
  parseMyCar,
  loadMyCar,
  saveMyCar,
  clearMyCar,
  matchesMyCar,
} from "./mycar";

function fakeStore(init?: string) {
  const mem = new Map<string, string>();
  if (init !== undefined) mem.set(MY_CAR_KEY, init);
  return {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    peek: () => mem.get(MY_CAR_KEY) ?? null,
  };
}

test("存了能读回来，坐标和标签都在", () => {
  const s = fakeStore();
  const car = { lng: 114.41563, lat: 30.51372, label: "南二舍充电棚东侧", at: "2026-12-08T18:20:00+08:00" };
  saveMyCar(s, car);
  assert.deepEqual(loadMyCar(s), car);
});

test("坏数据当没记过，不崩", () => {
  assert.equal(parseMyCar(null), null);
  assert.equal(parseMyCar("不是 json"), null);
  assert.equal(parseMyCar("[1,2,3]"), null);
  assert.equal(parseMyCar('{"lng":"114"}'), null, "字符串坐标不认");
  assert.equal(parseMyCar('{"lng":200,"lat":30}'), null, "超范围不认");
  assert.equal(loadMyCar(fakeStore("{")), null);
});

test("清掉之后就没有了", () => {
  const s = fakeStore();
  saveMyCar(s, { lng: 114.4, lat: 30.5, label: "", at: "" });
  assert.ok(loadMyCar(s));
  clearMyCar(s);
  assert.equal(loadMyCar(s), null);
});

test("搜「我的车」这类说法都算命中", () => {
  assert.ok(matchesMyCar("我的车"));
  assert.ok(matchesMyCar("我的车停哪了"));
  assert.ok(matchesMyCar("我的电动车"));
  assert.ok(!matchesMyCar("充电桩"));
});
