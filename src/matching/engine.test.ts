import assert from "node:assert/strict";
import { test } from "node:test";
import { match, slotsLeft, WEIGHT, type Candidate, type MatchContext, type MatchResult } from "./engine";
import type { Item } from "./item";
import type { Profile } from "./profile";
import { getScene, listScenes } from "./scenes";
import { LEXICAL } from "./semantic";

const NOW = new Date("2026-12-08T00:00:00+08:00");

function item(over: Partial<Item>): Item {
  return {
    id: "x",
    scene: "pair",
    side: "supply",
    when: { kind: "slots", slots: [{ start: "2026-12-09T18:00:00+08:00", end: "2026-12-09T20:00:00+08:00" }] },
    area: "east",
    placeId: 1,
    placeName: "东九楼",
    choices: { kind: "失物招领" },
    freeform: { description: "在东九楼捡到一把黑色雨伞" },
    payload: {},
    randomOptIn: false,
    state: "open",
    owner: "p1",
    createdAt: "2026-12-08T00:00:00+08:00",
    ...over,
  };
}

function profile(over: Partial<Profile> = {}): Profile {
  return {
    id: "p1",
    name: "测试",
    grade: "大三",
    gender: "不填",
    major: "计算机",
    story: "爱打羽毛球",
    tags: ["羽毛球"],
    avatar: null,
    cover: null,
    contact: "wx-test",
    createdAt: "2026-12-08T00:00:00+08:00",
    ...over,
  };
}

function cand(itemOver: Partial<Item>, profileOver: Partial<Profile> = {}, acceptedCount = 0): Candidate {
  const it = item(itemOver);
  return { item: it, profile: profile({ id: it.owner, ...profileOver }), acceptedCount };
}

const ctx: MatchContext = {
  now: NOW,
  similarity: LEXICAL.similarity,
  semanticLabel: LEXICAL.label,
};

const withSim = (value: number): MatchContext => ({ ...ctx, similarity: () => value });

async function run(base: Candidate, cands: Candidate[], context: MatchContext = ctx): Promise<MatchResult[]> {
  return match(base.item.scene, base, cands, context);
}

const pick = (results: MatchResult[], id: string) => results.find((r) => r.candidateId === id)!;

test("方向相同被拦", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({ id: "b", side: "supply" });
  const [r] = await run(base, [other]);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.blockedBy?.code, "H_SIDE");
  assert.equal(r.score, 0);
});

test("时间窗不重合被拦", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({
    id: "b",
    side: "demand",
    when: { kind: "slots", slots: [{ start: "2026-12-09T20:00:00+08:00", end: "2026-12-09T21:00:00+08:00" }] },
  });
  const [r] = await run(base, [other]);
  assert.equal(r.blockedBy?.code, "H_TIME");
});

test("种类不同被拦", async () => {
  const base = cand({ id: "a", side: "supply", choices: { kind: "失物招领" } });
  const other = cand({ id: "b", side: "demand", choices: { kind: "代取快递" } });
  const [r] = await run(base, [other]);
  assert.equal(r.blockedBy?.code, "H_KIND");
  assert.match(r.blockedBy!.detail, /失物招领.*代取快递/);
});

test("对方条目已撮合或已交接被拦", async () => {
  const base = cand({ id: "a", side: "supply" });
  for (const state of ["matched", "handed_off"] as const) {
    const [r] = await run(base, [cand({ id: "b", side: "demand", state })]);
    assert.equal(r.blockedBy?.code, "H_STATE");
  }
});

test("对方条目已过期被拦", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({
    id: "b",
    side: "demand",
    when: { kind: "slots", slots: [{ start: "2026-12-07T18:00:00+08:00", end: "2026-12-07T20:00:00+08:00" }] },
  });
  const [r] = await run(base, [other]);
  assert.equal(r.blockedBy?.code, "H_EXPIRED");
});

test("对方名额已满被拦", async () => {
  const base = cand({ id: "a", scene: "group", side: "demand", choices: { kind: "看电影" } });
  const other = cand(
    { id: "b", scene: "group", side: "supply", choices: { kind: "看电影" }, payload: { peopleMax: 2 } },
    {},
    2,
  );
  const [r] = await run(base, [other]);
  assert.equal(r.blockedBy?.code, "H_FULL");
});

test("自己的条目已过期，所有候选都拦，理由是这条过期", async () => {
  const base = cand({
    id: "a",
    side: "supply",
    when: { kind: "slots", slots: [{ start: "2026-12-07T18:00:00+08:00", end: "2026-12-07T20:00:00+08:00" }] },
  });
  const results = await run(base, [cand({ id: "b", side: "demand" }), cand({ id: "c", side: "demand" })]);
  assert.equal(results.length, 2);
  for (const r of results) assert.equal(r.blockedBy?.code, "H_EXPIRED_OWN");
});

test("不匹配自己", async () => {
  const base = cand({ id: "a", side: "supply" });
  const [r] = await run(base, [cand({ id: "a", side: "demand" })]);
  assert.equal(r.blockedBy?.code, "H_SELF");
});

test("匹配成功时每条理由都有代码、说明和分值，总分等于分值之和", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({ id: "b", side: "demand" }, { story: "丢了一把伞" });
  const [r] = await run(base, [other]);
  assert.equal(r.verdict, "match");
  assert.equal(r.blockedBy, null);
  assert.ok(r.reasons.length >= 3);
  for (const reason of r.reasons) {
    assert.ok(reason.code.length > 0);
    assert.ok(reason.label.length > 0);
    assert.ok(reason.detail.length > 0);
    assert.ok(Number.isInteger(reason.delta));
    assert.ok(reason.source === "rule" || reason.source === "semantic");
  }
  assert.equal(r.score, r.reasons.reduce((sum, x) => sum + x.delta, 0));
});

test("区域：同区加分，跨区扣分，有一方没填不加分", async () => {
  const base = cand({ id: "a", side: "supply", area: "east" });
  const cases: [string, Item["area"], number][] = [
    ["b", "east", WEIGHT.area],
    ["c", "west", -WEIGHT.area],
    ["d", null, 0],
  ];
  const results = await run(
    base,
    cases.map(([id, area]) => cand({ id, side: "demand", area })),
    withSim(0),
  );
  for (const [id, , delta] of cases) {
    const reason = pick(results, id).reasons.find((x) => x.code === "R_AREA")!;
    assert.equal(reason.delta, delta, id);
  }
});

test("选项：一致加分，不一致扣分，有一方没选不加不扣", async () => {
  const base = cand({
    id: "a",
    scene: "group",
    side: "supply",
    choices: { kind: "看电影", commitment: "一次" },
  });
  const results = await run(
    base,
    [
      cand({ id: "b", scene: "group", side: "demand", choices: { kind: "看电影", commitment: "一次" } }),
      cand({ id: "c", scene: "group", side: "demand", choices: { kind: "看电影", commitment: "长期" } }),
      cand({ id: "d", scene: "group", side: "demand", choices: { kind: "看电影" } }),
    ],
    withSim(0),
  );
  const delta = (id: string) =>
    pick(results, id).reasons.find((x) => x.code === "R_CHOICE_COMMITMENT")!.delta;
  assert.equal(delta("b"), WEIGHT.choice);
  assert.equal(delta("c"), -WEIGHT.choice);
  assert.equal(delta("d"), 0);
});

test("种类不参与加分，只有 compareFields 里的选项才加分", async () => {
  const base = cand({ id: "a", side: "supply", choices: { kind: "失物招领" } });
  const other = cand({ id: "b", side: "demand", choices: { kind: "失物招领" } });
  const [r] = await run(base, [other], withSim(0));
  assert.equal(r.reasons.filter((x) => x.code.startsWith("R_CHOICE")).length, 0);
  assert.equal(r.score, WEIGHT.area + WEIGHT.overlapMax);
});

test("时间重合分在 0 到 6 之间，每 10 分钟 1 分", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({
    id: "b",
    side: "demand",
    when: { kind: "slots", slots: [{ start: "2026-12-09T19:50:00+08:00", end: "2026-12-09T21:00:00+08:00" }] },
  });
  const [r] = await run(base, [other], withSim(0));
  const reason = r.reasons.find((x) => x.code === "R_OVERLAP")!;
  assert.equal(reason.delta, 1);
  assert.match(reason.detail, /10 分钟/);

  const full = cand({ id: "c", side: "demand" });
  const [r2] = await run(base, [full], withSim(0));
  assert.equal(r2.reasons.find((x) => x.code === "R_OVERLAP")!.delta, WEIGHT.overlapMax);
});

test("语义分 = 相似度 × 60，相似度夹到 0 到 1", async () => {
  const base = cand({ id: "a", side: "supply" });
  const other = cand({ id: "b", side: "demand" }, { story: "丢了一把伞" });
  const semantic = async (value: number) => {
    const [r] = await run(base, [other], withSim(value));
    return r.reasons.find((x) => x.code === "R_SEMANTIC")!;
  };
  assert.equal((await semantic(0.5)).delta, 30);
  assert.equal((await semantic(0.494)).delta, 30);
  assert.equal((await semantic(0)).delta, 0);
  assert.equal((await semantic(1.7)).delta, 60);
  assert.equal((await semantic(-3)).delta, 0);
  assert.equal((await semantic(Number.NaN)).delta, 0);
  assert.equal((await semantic(0.5)).source, "semantic");
});

test("有一方没写自由文本和自我介绍，语义分不加不扣", async () => {
  const base = cand({ id: "a", side: "supply", freeform: {} }, { story: "" });
  const other = cand({ id: "b", side: "demand" });
  const [r] = await run(base, [other], withSim(0.9));
  const reason = r.reasons.find((x) => x.code === "R_SEMANTIC")!;
  assert.equal(reason.delta, 0);
  assert.match(reason.detail, /没写/);
});

test("详细地点不参与打分：只差地点的两条候选同分", async () => {
  const base = cand({ id: "a", side: "supply", placeId: 1, placeName: "东九楼" });
  const near = cand({ id: "b", side: "demand", placeId: 1, placeName: "东九楼" });
  const far = cand({ id: "c", side: "demand", placeId: 999, placeName: "西十二楼" });
  const results = await run(base, [near, far], withSim(0.3));
  assert.equal(pick(results, "b").score, pick(results, "c").score);
  assert.ok(results.every((r) => r.reasons.every((x) => !x.code.includes("REACH"))));
});

test("文本相似主导排序：语义分高的排前面", async () => {
  const base = cand(
    { id: "a", side: "supply", area: "east" },
    { story: "爱打羽毛球" },
  );
  // 文本相近但跨区
  const similar = cand(
    {
      id: "b",
      side: "demand",
      area: "west",
      freeform: { description: "东九楼丢了一把黑色雨伞" },
    },
    { story: "羽毛球" },
  );
  // 同区但文本不相干
  const unrelated = cand(
    {
      id: "c",
      side: "demand",
      area: "east",
      freeform: { description: "求代取韵苑的快递" },
    },
    { story: "喜欢安静" },
  );
  const results = await run(base, [unrelated, similar]);
  const score = (id: string) => pick(results, id).score;
  assert.ok(score("b") > score("c"), `相近 ${score("b")} 应高于不相干 ${score("c")}`);
  assert.deepEqual(
    results.map((r) => r.candidateId),
    ["b", "c"],
  );
});

test("排序确定：能配上的在前按分数降序，同分和被拦的按 id 升序", async () => {
  const base = cand({ id: "a", side: "supply" });
  const results = await run(
    base,
    [
      cand({ id: "m", side: "demand" }),
      cand({ id: "z", side: "supply" }),
      cand({ id: "b", side: "supply" }),
      cand({ id: "k", side: "demand" }),
    ],
    withSim(0),
  );
  assert.deepEqual(
    results.map((r) => r.candidateId),
    ["k", "m", "b", "z"],
  );
});

test("同样的输入重复算，结果完全一致", async () => {
  const base = cand({ id: "a", scene: "group", side: "supply", choices: { kind: "看电影", commitment: "一次" } });
  const cands = [
    cand({ id: "b", scene: "group", side: "demand", choices: { kind: "看电影", commitment: "一次" } }),
    cand({ id: "c", scene: "group", side: "demand", choices: { kind: "看电影", commitment: "长期" } }),
    cand({ id: "d", scene: "group", side: "supply", choices: { kind: "看电影" } }),
  ];
  assert.deepEqual(await run(base, cands), await run(base, cands));
});

test("slotsLeft：只有供应侧带人数上限的条目才有名额", () => {
  assert.equal(slotsLeft(item({ side: "supply", payload: { peopleMax: 4 } }), 1), 3);
  assert.equal(slotsLeft(item({ side: "supply", payload: { peopleMax: 2 } }), 5), 0);
  assert.equal(slotsLeft(item({ side: "supply" }), 0), null);
  assert.equal(slotsLeft(item({ side: "demand", payload: { peopleMax: 2 } }), 0), null);
});

test("三个场景都已注册，未知场景没有", () => {
  assert.deepEqual(
    listScenes().map((s) => s.key),
    ["pair", "group", "venue"],
  );
  assert.equal(getScene("group")?.peopleMax, true);
  assert.equal(getScene("nope"), null);
  assert.equal(getScene(""), null);
});

test("未知场景直接报错，不静默返回空", async () => {
  const base = cand({ id: "a", scene: "pair" });
  await assert.rejects(() => match("nope", base, [], ctx), /未知场景/);
});

test("时间都行：不按时间硬拦，时间那项给 0 分并说清原因", async () => {
  const base = cand({ id: "a", side: "supply", when: { kind: "any" } });
  const other = cand({
    id: "b",
    side: "demand",
    when: { kind: "slots", slots: [{ start: "2026-12-20T18:00:00+08:00", end: "2026-12-20T20:00:00+08:00" }] },
  });
  const [r] = await run(base, [other]);
  assert.equal(r.verdict, "match");
  const overlap = r.reasons.find((reason) => reason.code === "R_OVERLAP")!;
  assert.equal(overlap.delta, 0);
  assert.equal(overlap.label, "时间都行");
  assert.match(overlap.detail, /不卡时间/);
});

test("多块时间段：取所有组合里重合最多的一对", async () => {
  const base = cand({
    id: "a",
    side: "supply",
    when: {
      kind: "slots",
      slots: [
        { start: "2026-12-09T09:00:00+08:00", end: "2026-12-09T10:00:00+08:00" },
        { start: "2026-12-09T18:00:00+08:00", end: "2026-12-09T20:00:00+08:00" },
      ],
    },
  });
  const other = cand({
    id: "b",
    side: "demand",
    when: { kind: "slots", slots: [{ start: "2026-12-09T19:00:00+08:00", end: "2026-12-09T20:00:00+08:00" }] },
  });
  const [r] = await run(base, [other]);
  assert.equal(r.verdict, "match");
  const overlap = r.reasons.find((reason) => reason.code === "R_OVERLAP")!;
  assert.equal(overlap.detail, "时间重合 60 分钟");
  assert.equal(overlap.delta, Math.round(60 / 10));
});

test("选项选「不确定」时不在这项上挑，也不扣分", async () => {
  const base = cand({
    id: "a",
    scene: "group",
    side: "supply",
    choices: { kind: "看电影", commitment: "不确定" },
    payload: { peopleMax: 4 },
    freeform: { description: "想找人一起看电影" },
  });
  const other = cand({
    id: "b",
    scene: "group",
    side: "demand",
    choices: { kind: "看电影", commitment: "长期" },
    freeform: { description: "想找人一起看电影" },
  });
  const [r] = await run(base, [other]);
  assert.equal(r.verdict, "match");
  const choice = r.reasons.find((reason) => reason.code.startsWith("R_CHOICE"))!;
  assert.equal(choice.delta, 0);
  assert.match(choice.detail, /不确定/);
});
