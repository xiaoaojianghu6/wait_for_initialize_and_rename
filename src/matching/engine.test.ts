import { test } from "node:test";
import assert from "node:assert/strict";
import { match, type MatchContext } from "./engine";
import { getScene } from "./scenes";
import type { Item } from "./item";

function item(over: Partial<Item>): Item {
  return {
    id: over.id ?? "x",
    scene: "pair",
    side: "supply",
    whenStart: "2026-12-09T18:00:00+08:00",
    whenEnd: "2026-12-09T20:00:00+08:00",
    placeId: 1,
    placeName: "东九楼",
    reachState: "known",
    choices: { kind: "失物招领" },
    freeform: {},
    payload: {},
    contact: "",
    state: "open",
    owner: "tester",
    createdAt: "2026-12-08T00:00:00+08:00",
    ...over,
  };
}

const ctx: MatchContext = {
  now: new Date("2026-12-08T00:00:00+08:00"),
  coordOf: (i) => (i.placeId == null ? null : { lng: 114.41 + i.placeId * 0.001, lat: 30.51 }),
  walkMinutes: (a, b) => Math.round(Math.abs(a.lng - b.lng) * 10000),
};

test("方向相同被拦，并说明原因", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply" });
  const b = item({ id: "b", side: "supply" });
  const [r] = match(scene, a, [{ item: b, coord: ctx.coordOf(b) }], ctx);
  assert.equal(r.verdict, "blocked");
  assert.ok(r.blockedBy.some((x) => x.code === "H_SIDE"));
});

test("时间窗不重叠被拦", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply" });
  const b = item({
    id: "b",
    side: "demand",
    whenStart: "2026-12-09T21:00:00+08:00",
    whenEnd: "2026-12-09T22:00:00+08:00",
  });
  const [r] = match(scene, a, [{ item: b, coord: ctx.coordOf(b) }], ctx);
  assert.equal(r.verdict, "blocked");
  assert.ok(r.blockedBy.some((x) => x.code === "H_TIME"));
});

test("场景类型不同被拦", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply", choices: { kind: "失物招领" } });
  const b = item({ id: "b", side: "demand", choices: { kind: "代取快递" } });
  const [r] = match(scene, a, [{ item: b, coord: ctx.coordOf(b) }], ctx);
  assert.equal(r.verdict, "blocked");
  assert.ok(r.blockedBy.some((x) => x.code === "H_KIND"));
});

test("匹配成功时每条理由都有 code、label、delta 和数字证据", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply", placeId: 1 });
  const b = item({ id: "b", side: "demand", placeId: 2 });
  const [r] = match(scene, a, [{ item: b, coord: ctx.coordOf(b) }], ctx);
  assert.equal(r.verdict, "match");
  assert.ok(r.reasons.length >= 3);
  for (const reason of r.reasons) {
    assert.ok(reason.code, "缺 code");
    assert.ok(reason.label, "缺 label");
    assert.equal(typeof reason.delta, "number");
    assert.equal(typeof reason.detail, "object");
  }
  assert.equal(r.score, r.reasons.reduce((s, x) => s + x.delta, 0));
});

test("地点识别不出时扣分并明说，不当作可达", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply" });
  const b = item({ id: "b", side: "demand", placeId: null, reachState: "unknown" });
  const [r] = match(scene, a, [{ item: b, coord: null }], ctx);
  assert.equal(r.verdict, "match");
  const unknown = r.reasons.find((x) => x.code === "R_REACH_UNKNOWN");
  assert.ok(unknown, "应当有一条说明可达性未知");
  assert.ok(unknown.delta < 0, "未知应当扣分");
});

test("排序确定：同分按 id 升序", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a", side: "supply", placeId: 1 });
  const cands = [
    { item: item({ id: "c", side: "demand", placeId: 2 }), coord: { lng: 114.42, lat: 30.51 } },
    { item: item({ id: "b", side: "demand", placeId: 2 }), coord: { lng: 114.42, lat: 30.51 } },
  ];
  const rs = match(scene, a, cands, ctx);
  const matched = rs.filter((r) => r.verdict === "match");
  assert.equal(matched[0].candidateId, "b");
  assert.equal(matched[1].candidateId, "c");
});

test("不匹配自己", () => {
  const scene = getScene("pair")!;
  const a = item({ id: "a" });
  const rs = match(scene, a, [{ item: a, coord: ctx.coordOf(a) }], ctx);
  assert.equal(rs.length, 0);
});

test("三个场景都已注册", () => {
  for (const key of ["pair", "group", "venue"]) {
    assert.ok(getScene(key), `缺场景 ${key}`);
  }
  assert.equal(getScene("不存在"), null);
});
